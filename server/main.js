"use strict";
// fh-clothing: a clothing shop, a wardrobe and a barber. The page only says which piece or which outfit; prices, room, money, distance and whose things
// they are is all decided here, one request at a time for each player.
const fs = require("fs"), path = require("path"), crypto = require("crypto");
const createFitting = require("./fitting.js"), createTill = require("./till.js"), createWardrobe = require("./wardrobe.js"), barber = require("./barber.js");
const { parse: parseSettings, forSale, DEFAULTS } = require("./settings.js"), PIECES = require("./pieces.js");
const { text, pageOf, namesOf, Refusal } = require("./lang.js");
const { SLOTS, slotOf } = createFitting, NAME = "fh-clothing";
const LENT = `${NAME}:lent`, OUTFITS = `${NAME}:outfits`; // character metadata
const RADIUS = 300, UP = 100, READY_TRIES = 60; // cm; seconds an inventory gets to be in place

const core = Imports.get("hmp-core"), Hmp = Imports.get("hmp-lib");
const soft = (name) => { try { const api = Imports.get(name); return api && Object.keys(api).length ? api : null; } catch (_) { return null; } };
const log = { info: (t) => console.log(`[${NAME}] ${t}`), warn: (t) => console.warn(`[${NAME}] ${t}`), error: (t) => console.error(`[${NAME}] ${t}`) };
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const limit = Hmp.rateLimit.create({ limit: 25, windowMs: 3000 });

// ---- settings
const FILE = path.resolve(process.cwd(), "data/fh-clothing.json");
let raw = {}, settings, goods, byId;
const write = () => { fs.mkdirSync(path.dirname(FILE), { recursive: true }); fs.writeFileSync(`${FILE}.tmp`, `${JSON.stringify(raw, null, 2)}\n`); fs.renameSync(`${FILE}.tmp`, FILE); };
function load() {
  let broken = false;
  try { raw = JSON.parse(fs.readFileSync(FILE, "utf8").replace(/^\uFEFF/, "")); } catch (error) { raw = {}; broken = error.code !== "ENOENT"; if (broken) log.error(`data/fh-clothing.json cannot be read, it is left as it is: ${error.message}`); }
  settings = parseSettings(raw);
  if (!broken) { const { points, radius, maxCart, ...rest } = raw; raw = { ...DEFAULTS, ...rest, shops: settings.shops, wardrobes: settings.wardrobes }; write(); }
  let real = null;
  try { const all = InventoryCatalog.list({ inventoryable: true }).filter((d) => d && d.kind === "gear"); if (all.length) real = new Set(all.map((d) => d.itemId)); } catch (_) {}
  goods = forSale(PIECES, settings, slotOf, (id) => !real || real.has(id));
  byId = new Map(goods.map((one) => [one.id, one]));
  return !broken;
}

// ---- words
const t = (key, values) => text(settings.language, key, values);
// What fh-inventory answers, in the player's language. Anything else is for the console.
const KNOWN = { "No room in the bag.": "bagFull", "There is no more room here.": "wardrobeFull", "That piece is not in your bag.": "notYours", "That piece is not here any more.": "notYours" };
function reason(error) {
  if (error.key) return t(error.key, error.values);
  if (KNOWN[error.message]) return t(KNOWN[error.message]);
  log.warn(error.message);
  return t("odd");
}

// ---- who, and what is theirs
const characterId = (player) => { try { const c = core.characters.active(player); return c ? c.id : null; } catch (_) { return null; } };
const online = (player) => Boolean(player) && player.connected !== false;
const send = (player, event, payload) => { try { if (online(player)) player.emit(`${NAME}:${event}`, JSON.stringify(payload || {})); } catch (error) { log.warn(`${event} not sent: ${error.message}`); } };
const bag = () => { const api = soft("fh-inventory"); return api && api.inventory && api.inventory.ownRows && api.fitting ? api : null; }; // from fh-inventory 1.2: older ones only draw
const rows = (player) => { const own = bag(); if (own) return own.inventory.ownRows(player); try { return player.inventory.list() || []; } catch (_) { return []; } };
const boxes = () => { const own = bag(); return own && own.inventory.boxes && own.inventory.boxes.available ? own.inventory.boxes : null; };
const bank = () => { const api = soft("hmp-banking"); return api && api.transactions && api.accounts ? api : null; };
const newVariation = () => crypto.randomBytes(16).toString("hex");

const fitting = createFitting({
  lends: () => Boolean(bag()), rows, characterId, newVariation, warn: log.warn,
  hide: (player, pieces) => { const own = bag(); if (own) own.fitting.set(player.id, pieces); },
  record: (id, saved) => (saved ? core.metadata.setCharacter(id, LENT, saved) : core.metadata.deleteCharacter(id, LENT)),
});
const journal = createTill.createJournal({ fs, path, file: path.resolve(process.cwd(), "data/fh-clothing-payments.json"), log });
const till = createTill({
  rows, bank, journal, memo: () => t("shop"), holds: (character, change) => barber.holds(core, character, change), newVariation, characterId, log,
  owned: async (player) => [...rows(player), ...(boxes() ? await boxes().list(player, "wardrobe") : [])],
  newReference: (id) => `${NAME}:${id}:${Date.now().toString(36)}${crypto.randomBytes(4).toString("hex")}`,
});
const wardrobe = () => createWardrobe({ rows, boxes, characterId, put: fitting.put, most: settings.maxOutfits, space: settings.wardrobeSpace, warn: log.warn,
  store: { get: (id) => core.metadata.getCharacter(id, OUTFITS), set: (id, list) => core.metadata.setCharacter(id, OUTFITS, list) } });

// ---- one thing at a time for each player
const sessions = new Map(), queues = new Map(); // playerId -> { kind, character, point, fit, busy }
const paid = new Map(); // playerId -> the barber change last paid for, until their game has shown it or said it could not
function inTurn(player, work) {
  const next = (queues.get(player.id) || Promise.resolve()).then(work).catch((error) => { send(player, "error", { message: reason(error) }); });
  queues.set(player.id, next);
  next.then(() => { if (queues.get(player.id) === next) queues.delete(player.id); });
  return next;
}
const world = (player) => player.virtualWorld || 0;
const near = (player, point, more = 1) => {
  if (!point) return true;
  const at = player.position;
  return Boolean(at) && (point.virtualWorld || 0) === world(player) && Math.hypot(at.x - point.x, at.y - point.y, at.z - point.z) <= (Number(point.radius) || RADIUS) * more;
};
function here(player) {
  const s = sessions.get(player.id);
  if (!s || (s.fit && s.fit.over) || characterId(player) !== s.character) throw new Refusal("closed");
  if (!near(player, s.point, 1.5)) throw new Refusal("far");
  return s;
}

async function money(player) {
  let inBank = null;
  if (bank()) { try { const account = await bank().accounts.personal(player); inBank = Math.max(0, Number(account.balance) || 0); } catch (_) {} }
  return { cash: till.cashOf(player), bank: inBank };
}
async function shopModel(player) {
  return { ...(await money(player)), owned: [...new Set(rows(player).filter((r) => slotOf(r.itemId)).map((r) => r.itemId))], basket: settings.maxBasket };
}
const modelOf = async (player, s) => (s.kind === "shop" ? shopModel(player) : s.kind === "barber" ? money(player) : wardrobe().model(player));
const bodyOf = (player) => { try { return player.getLook().gender === "female" ? "f" : "m"; } catch (_) { return player.gender === "female" ? "f" : "m"; } };
const wearing = (s) => (s.fit ? Object.fromEntries(Object.entries(s.fit.wanted).filter(([, id]) => id)) : {});
const refresh = async (player, s, more) => send(player, "model", { ...(await modelOf(player, s)), trying: wearing(s), ...more });

const open = (player, kind, point) => inTurn(player, async () => {
  const id = characterId(player);
  if (id === null) throw new Refusal("noCharacter");
  if (sessions.has(player.id)) return;
  if (kind === "barber" && !settings.barber) throw new Refusal("barberClosed");
  if (!player.gear || !player.inventory || !player.gear.equipped()) throw new Refusal("notReady");
  if (!(await putRight(player))) throw new Refusal("puttingBack");
  const s = { kind, character: id, point: point || null, fit: kind === "barber" ? null : fitting.start(player), busy: false };
  sessions.set(player.id, s);
  send(player, "open", { kind, title: (point && point.label) || t(kind), words: pageOf(settings.language), body: bodyOf(player), house: String(player.house || ""), goods: kind === "shop" ? goods : [], names: namesOf(settings.language, settings.names), ...(kind === "barber" ? { barber: { tabs: barber.tabsOf(settings).map((cat) => ({ cat, price: barber.priceOf(cat, settings) })) } } : {}), model: { ...(await modelOf(player, s)), trying: {} } });
});
// What was lent goes back before anything else is done. Afterwards they try on from what they have then.
async function undress(player, s) {
  s.busy = true;
  if (!(await fitting.end(player, s.fit))) throw new Refusal("puttingBack");
}
async function settled(player, s) { if (s.fit.lent.length) return; /* still lent: never forgotten */ for (let n = 0; n < 20 && online(player) && Object.entries(player.gear.equipped() || {}).some(([slot, on]) => on && slotOf(on.itemId) === slot && rows(player).some((r) => r.itemId === on.itemId && r.variation === on.variation && !r.equipped)); n++) await wait(100); s.fit = fitting.start(player); }
async function working(player, work, done) {
  const s = here(player);
  let result;
  try { if (s.fit) await undress(player, s); result = await work(s); } finally { if (sessions.get(player.id) === s) { if (s.fit) await settled(player, s); s.busy = false; await refresh(player, s); } }
  if (done) send(player, "done", { message: typeof done === "function" ? done(result) : t(done) });
}
const close = (player, told) => inTurn(player, async () => {
  const s = sessions.get(player.id);
  if (!s) return;
  if (told) send(player, "close");
  const back = s.fit ? await fitting.end(player, s.fit) : true;
  sessions.delete(player.id);
  if (s.fit) fitting.leave(player, s.fit);
  if (!back && online(player)) { log.warn(`Clothes lent to #${player.id} are not all back yet`); setTimeout(() => comeBack(player), 5000); }
});

// ---- what the page asks for
const piece = (req) => { const p = req.piece || {}; if (typeof p.itemId !== "string" || typeof p.variation !== "string") throw new Refusal("pickPiece"); return { itemId: p.itemId, variation: p.variation }; };
const index = (req) => { if (!Number.isInteger(req.index) || req.index < 0) throw new Refusal("pickOutfit"); return req.index; };
const only = (s, kind) => { if (s.kind !== kind) throw new Refusal("notHere"); };

// Trying on does not wait in the queue: only the last click counts.
function tryOn(player, req) {
  const s = here(player);
  if (s.busy) return;
  only(s, "shop");
  const wanted = {};
  for (const [slot, id] of Object.entries(req.wear || {})) { if (id && (!byId.has(id) || byId.get(id).slot !== slot)) throw new Refusal("notSold"); if (SLOTS.includes(slot)) wanted[slot] = id; }
  fitting.want(player, s.fit, wanted);
}
async function buy(player, req) {
  const s = here(player);
  only(s, "shop");
  const ids = [...new Set((Array.isArray(req.ids) ? req.ids : []).filter((id) => typeof id === "string"))], how = req.pay === "bank" ? "bank" : "cash";
  if (!ids.length) throw new Refusal("emptyBasket");
  if (ids.length > settings.maxBasket) throw new Refusal("tooMany", { n: settings.maxBasket });
  if (!ids.every((id) => byId.has(id))) throw new Refusal("soldOut");
  const total = ids.reduce((t, id) => t + byId.get(id).price, 0), tried = wearing(s);
  await working(player, async () => {
    const own = bag(), room = own ? await own.inventory.freeSlots(player) : Infinity;
    if (room < ids.length) throw new Refusal("noRoom", { pieces: ids.length, free: room });
    here(player);
    const items = await till.pay(player, ids, total, how);
    log.info(`#${player.id} (character ${s.fit.character}) bought ${ids.join(", ")} for ${total} (${how})`);
    send(player, "bought", { ids });
    for (const one of items) if (tried[slotOf(one.itemId)] === one.itemId) await fitting.put(player, slotOf(one.itemId), one).catch((error) => log.warn(`${one.itemId} is in the bag, but not put on: ${error.message}`));
  }, () => t("bought", { n: ids.length, total }));
}
const told = ({ missing, failed, full }) => [missing ? t("missing", { n: missing }) : "", failed ? t("refused", { n: failed }) : "", full ? t("stays") : ""].filter(Boolean).join(" ") || t("dressed");
// The barber: every change is paid for on its own. It is paid and written down with the character, or neither; then their game shows it.
async function changeLook(player, req) {
  const s = here(player), how = req.pay === "bank" ? "bank" : "cash";
  let total = 0;
  await working(player, async () => {
    const character = s.character, look = await barber.base(core, player, character);
    if (!look) throw new Refusal("lookNotReady");
    const patch = barber.validate(req.patch, barber.tabsOf(settings), look), cats = Object.keys(patch);
    total = cats.reduce((sum, cat) => sum + (patch[cat] === "" ? 0 : barber.priceOf(cat, settings)), 0); // taking the beard off is free
    here(player);
    const apply = async () => {
      await barber.save(core, player, character, patch);
      log.info(`#${player.id} (character ${character}) ${total ? `paid ${total} (${how})` : "changed for free"} at the barber: ${cats.join(", ")}`);
      paid.set(player.id, { character, patch });
      send(player, "apply", { patch });
    };
    if (total > 0) await till.charge(player, total, how, t("barber"), patch, apply);
    else await apply().catch((error) => { log.warn(error.message); throw new Refusal("changeFailed"); });
  }, () => (total > 0 ? t("changed", { total }) : t("changedFree")));
}
// Their game could not take the change into its creator: the server puts the look on them itself. Only what was just paid, and only once.
Events.onClient(`${NAME}:unapplied`, (player) => {
  const last = player && paid.get(player.id);
  if (!last || characterId(player) !== last.character) return;
  paid.delete(player.id);
  try { player.setLook(barber.merge(player.getLook(), last.patch), (error) => { if (error) log.warn(`The barber change is on from the next visit: ${error.message || error.code}`); }); }
  catch (error) { log.warn(`The barber change is on from the next visit: ${error.message}`); }
});
const inWardrobe = (work, done) => (player, req) => { only(here(player), "wardrobe"); return working(player, () => work(player, req), done); };
const actions = {
  buy,
  save: inWardrobe((p, req) => wardrobe().save(p, req.name), "saved"),
  rename: inWardrobe((p, req) => wardrobe().rename(p, index(req), req.name), "renamed"),
  remove: inWardrobe((p, req) => wardrobe().remove(p, index(req)), "deleted"),
  wear: inWardrobe((p, req) => wardrobe().wear(p, index(req)), told),
  keep: inWardrobe((p, req) => wardrobe().keep(p, piece(req)), "putAway"),
  take: inWardrobe((p, req) => wardrobe().take(p, piece(req)), "inBag"),
  change: (player, req) => { only(here(player), "barber"); return changeLook(player, req); },
};
const parse = (text) => { try { if (typeof text === "string" && text.length > 8192) return {}; const v = typeof text === "string" ? JSON.parse(text || "{}") : text; return v && typeof v === "object" && !Array.isArray(v) ? v : {}; } catch (_) { return {}; } };
const from = (event, act) => Events.onClient(`${NAME}:${event}`, (player, text) => {
  if (!player || !limit.allow(player.id)) return;
  try { act(player, parse(text)); } catch (error) { send(player, "error", { message: reason(error) }); }
});
from("try", tryOn);
Events.onClient(`${NAME}:closed`, (player) => { if (player) close(player); });
// The player's game would not let the barber open: the window is dropped before it is shown.
Events.onClient(`${NAME}:busy`, (player) => {
  if (!player) return;
  inTurn(player, async () => {
    const s = sessions.get(player.id);
    if (s && s.kind === "barber") { sessions.delete(player.id); if (s.fit) fitting.leave(player, s.fit); }
    send(player, "error", { message: t("barberBusy") });
  });
});
for (const [name, act] of Object.entries(actions)) from(name, (player, req) => {
  const s = sessions.get(player.id);
  if (!s || s.asked) return; // a second click on the same button
  s.asked = true;
  inTurn(player, () => act(player, req)).then(() => { s.asked = false; });
});

// ---- after a crash, or for someone who left with the window open
async function putRight(player) {
  const id = characterId(player);
  if (id === null) return false;
  const saved = await core.metadata.getCharacter(id, LENT);
  return saved ? fitting.recover(player, id, saved) : true;
}
const comeBack = (player, tries = 0) => {
  const id = online(player) ? characterId(player) : null, own = bag();
  if (id === null) return;
  const ready = Boolean(own && own.inventory.isReady && own.inventory.isReady(player));
  if ((own && !ready || !player.gear || !player.gear.equipped()) && tries < READY_TRIES) { setTimeout(() => { if (characterId(player) === id) comeBack(player, tries + 1); }, 1000); return; }
  if (own && !ready) return;
  inTurn(player, async () => {
    if (sessions.has(player.id) || characterId(player) !== id) return;
    try { await putRight(player); await till.recover(player, ready); } catch (error) { log.warn(`Character ${id}: ${error.message}`); }
  });
};
function gone(player) {
  const s = player && sessions.get(player.id);
  if (!s) return;
  sessions.delete(player.id);
  if (s.fit) fitting.leave(player, s.fit);
  send(player, "close");
}
Events.on("playerDisconnect", (player) => { if (player) { gone(player); queues.delete(player.id); paid.delete(player.id); } });
Events.on("hmp:character:unloading", (e) => gone(e && e.session && e.session.player));
Events.on("hmp:character:loaded", (e) => { const player = e && e.session && e.session.player; if (player) setTimeout(() => comeBack(player), 5000); });
setInterval(() => { for (const player of PlayerManager.getAll()) { const s = sessions.get(player.id); if (s && !s.busy && !near(player, s.point, 1.5)) close(player, true); } }, 1000);

// ---- the places
let offers = [], prompts = []; // prompts: for client/prompt.js
const tellPrompts = (player) => send(player, "prompt", { points: prompts });
Events.onClient(`${NAME}:hello`, (player) => { if (player && limit.allow(player.id)) tellPrompts(player); });
function place() {
  for (const off of offers) { try { off(); } catch (_) {} }
  offers = []; prompts = [];
  const interact = soft("hmp-interact");
  if (!interact || !interact.register) return;
  for (const [kind, list, label] of [["shop", settings.shops, t("browse")], ["wardrobe", settings.wardrobes, t("open")], ["barber", settings.barber ? settings.barbers : [], t("browseHair")]]) for (const p of list) {
    // Who stands there. A body the game does not know leaves the place as it is without one.
    const npc = kind !== "wardrobe" && /^[A-Za-z0-9_]{1,64}$/.test(String(p.npc || "")) ? { character: { characterId: String(p.npc), yaw: Number(p.yaw) || 0 } } : {};
    const offer = (body) => offers.push(interact.register({ id: `${NAME}.${kind}.${p.name}`, resource: NAME, label, description: p.label || "", position: { x: p.x, y: p.y, z: p.z }, ...(p.areaId ? { areaId: p.areaId } : {}),
        radius: Number(p.radius) || RADIUS, promptOffsetZ: UP, requirements: { character: true }, handler: ({ player }) => { if (near(player, p, 1.5)) open(player, kind, p); }, ...body }));
    try {
      try { offer(npc); } catch (error) { if (!npc.character) throw error; log.warn(`${kind} '${p.name}' has nobody standing there, '${p.npc}': ${error.message}`); offer({}); }
      prompts.push({ id: `${NAME}.${kind}.${p.name}`, x: p.x, y: p.y, z: p.z, up: UP, text: label });
    } catch (error) { log.warn(`${kind} '${p.name}' has no prompt: ${error.message}`); }
  }
  for (const player of PlayerManager.getAll()) tellPrompts(player);
}
async function isStaff(player) {
  try { if (await core.groups.has(player, "admin", 0)) return true; } catch (_) {}
  const admin = soft("hmp-admin");
  try { if (admin && await admin.permissions.has(player, "command.clothing") === true) return true; } catch (_) {}
  const menu = soft("afk-adminmenu");
  try { return Boolean(menu && await menu.admin.can(player, "world") === true); } catch (_) { return false; }
}
const KINDS = { clothingshop: ["shop", "shops"], wardrobe: ["wardrobe", "wardrobes"], barber: ["barber", "barbers"] };
async function command(player, word, args) {
  const [kind, list] = KINDS[word], say = (text) => player.sendChat(`[${kind}] ${text}`), what = String(args[0] || "").toLowerCase(), staff = await isStaff(player);
  const anywhere = word === "wardrobe" ? settings.wardrobeAnywhere : settings.barberAnywhere;
  if ((word === "wardrobe" || word === "barber") && !what && (staff || anywhere)) return open(player, kind, null);
  if (!staff) return say(word === "wardrobe" ? t("goThere") : word === "barber" ? t("goThereBarber") : "You do not have permission to do that.");
  const name = String(args[1] || "").toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 40), points = settings[list];
  if (what === "open") return open(player, kind, null);
  if (what === "list") return say(points.length ? points.map((p) => p.name + (p.label ? ` (${p.label})` : "")).join(", ") : "None yet.");
  if (what === "reload") { const fine = load(); place(); return say(fine ? `Settings read again: ${goods.length} pieces for sale.` : "data/fh-clothing.json has a mistake in it, look at the server's console."); }
  const manned = word !== "wardrobe";
  if (what !== "add" && what !== "remove" && !(what === "npc" && manned)) return say(`/${word} add <name> [label], remove <name>, ${manned ? "npc <name> [character | off], " : ""}list, open, reload`);
  if (!name) return say(`Give it a name: /${word} ${what} <name>`);
  const others = points.filter((p) => p.name !== name);
  if (what === "remove" && others.length === points.length) return say(`There is no '${name}'.`);
  const spot = () => {
    let location = null;
    try { location = player.location(); } catch (_) {}
    const at = player.position;
    return { x: Math.round(at.x), y: Math.round(at.y), z: Math.round(at.z), yaw: Math.round(Number(location && location.yaw) || 0), area: location && location.areaId };
  };
  if (what === "npc") {
    const old = points.find((p) => p.name === name), who = String(args[2] || "");
    if (!old) return say(`There is no '${name}'.`);
    if (/^off$/i.test(who)) { const { npc, yaw, ...rest } = old; others.push(rest); }
    else {
      const npc = who || old.npc || settings[`${kind}Npc`] || DEFAULTS[`${kind}Npc`];
      let known = /^[A-Za-z0-9_]{1,64}$/.test(npc);
      try { known = known && Character.isAllowed(npc); } catch (_) {}
      if (!known) return say(`The game has no character '${npc}'. The names are in the README of hmp-interact.`);
      const { area, ...at } = spot(), { areaId, virtualWorld, ...rest } = old; // it comes to where the staff stands
      others.push({ ...rest, ...at, npc, ...(area ? { areaId: area } : {}), ...(world(player) ? { virtualWorld: world(player) } : {}) });
    }
  }
  if (what === "add") {
    const { area, yaw, ...at } = spot(), npc = manned && settings[`${kind}Npc`], label = args.slice(2).join(" ").trim().slice(0, 60);
    others.push({ name, ...(label ? { label } : {}), ...at, radius: RADIUS, ...(npc ? { npc, yaw } : {}), ...(area ? { areaId: area } : {}), ...(world(player) ? { virtualWorld: world(player) } : {}) });
  }
  raw[list] = others; write(); settings = parseSettings(raw); place();
  say(what === "add" ? `'${name}' is here now.` : what === "npc" ? (/^off$/i.test(String(args[2] || "")) ? `Nobody stands at '${name}' now.` : `Here they are, at '${name}'.`) : `'${name}' is gone.`);
}
Events.on("chatCommand", (player, _message, word, args) => { const w = String(word || "").toLowerCase().replace(/^\//, ""); if (player && KINDS[w]) command(player, w, Array.isArray(args) ? args : String(args || "").split(/\s+/).filter(Boolean)).catch((error) => log.warn(`/${w}: ${error.message}`)); });

Events.on("resourceStart", (name) => { if (name === "hmp-interact") place(); });
Events.on("resourceStop", (name) => {
  if (name === "fh-inventory") for (const player of PlayerManager.getAll()) gone(player); // what was lent is put right when they come back
  if (name !== NAME) return;
  for (const off of offers) { try { off(); } catch (_) {} }
  for (const player of PlayerManager.getAll()) gone(player);
});
load(); place();
for (const player of PlayerManager.getAll()) comeBack(player);
log.info(`Ready: ${goods.length} pieces for sale, ${settings.shops.length} shop(s), ${settings.wardrobes.length} wardrobe(s), ${settings.barbers.length} barber(s).`);
