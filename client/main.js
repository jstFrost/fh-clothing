// fh-clothing (client): the page of the shop, the wardrobe and the barber, and the camera in front of the character. Nothing is decided here.
(function () {
  "use strict";
  const NAME = "fh-clothing", { input } = Imports.get("hmp-lib");
  const prompt = require("./prompt.js")({ name: NAME, quiet: () => open });
  const QUIET_MS = 10000, MAPS = /minimap|compass/i;
  const SENDS = ["try", "buy", "save", "rename", "remove", "wear", "keep", "take", "change"];
  let view = -1, ready = false, open = false, waiting = null, lease = null, watch = null, names = false, maps = [], quietAt = 0, creator = false, openRetry = null, openToken = 0, redo = null, latest = null;
  const attempt = (what, task) => { try { return task(); } catch (error) { console.warn(`[${NAME}] ${what}: ${error.message}`); return null; } };
  const room = require("./room.js")({ attempt });
  const parse = (payload) => { try { return (typeof payload === "string" ? JSON.parse(payload || "{}") : payload) || {}; } catch (_) { return {}; } };
  const server = (name, payload) => Events.emitServer(`${NAME}:${name}`, JSON.stringify(payload || {}));
  const toPage = (name, data) => { if (ready) Web.emit(view, name, data || {}); else if (name === "open") waiting = data; };
  // The clothes that come and go while trying on are no news. Asked again before it runs out.
  const quiet = () => { if (Date.now() < quietAt) return; quietAt = Date.now() + QUIET_MS / 2; try { LocalPlayer.muteNotifications(QUIET_MS); } catch (_) {} };

  function make() {
    if (view >= 0) return true;
    const made = attempt("page", () => Web.createView(`fw://resources/${NAME}/ui/index.html`, { visible: false, zIndex: 195 }));
    if (typeof made !== "number" || made < 0) return false;
    view = made;
    Web.on(view, "ready", () => { ready = true; if (waiting) { const data = waiting; waiting = null; toPage("open", data); } });
    Web.on(view, "close", close);
    Web.on(view, "camera", (raw) => { const { dist, height, pitch, fov, shift } = parse(raw); if (open) attempt("camera", () => CreatorPreview.setCamera(room.fit({ dist, height, pitch, fov, shift }))); });
    Web.on(view, "turn", (raw) => { if (open) attempt("turn", () => CreatorPreview.rotate(Number(parse(raw).by) || 0)); });
    for (const name of SENDS) Web.on(view, name, (raw) => { if (open) server(name, parse(raw)); });
    Web.on(view, "preview", (raw) => { if (open) preview(parse(raw)); });
    return true;
  }

  // ---- the barber: the game's creator session, held only while the barber window is up
  const MAKEUP = ["makeupLip", "makeupEyeshadow", "makeupEyeliner", "makeupBlush"];
  const BARBER = ["hairStyle", "hairColour", "facialHair", "facialHairColor", "marking3", ...MAKEUP];
  function hold(on) {
    if (on && !creator) creator = attempt("begin", () => Creator.begin()) === true;
    return creator;
  }
  // What they had on when they sat down, and what was tried since. Creator.cancel() reloads the body, and the reload ends after the picked
  // colours ("#rrggbb") were put back, so it loses them. What was tried is therefore changed back like any other try and committed: no reload.
  let before = null, colours = null;
  const tried = new Set(), COLOURS_MS = 1500; // ms: a reload has ended by then
  const picked = () => { const own = {}; for (const name of ["hairColour", "browColour", "eyeColour"]) if (before && /^#/.test(before[name] || "")) own[name] = before[name]; return own; };
  function putBack() {
    const patch = {};
    for (const name of BARBER) if (tried.has(name) && !MAKEUP.includes(name)) patch[name] = before[name] || "";
    if (tried.has("hairStyle") && before.hairColour) patch.hairColour = before.hairColour; // after the cut, which brings its own
    const names = Object.keys(patch);
    if (names.some((name) => !patch[name] && !/^facialHair/.test(name))) return false; // nothing known to go back to
    if (names.length && attempt("back", () => Creator.applyPatch(patch)) !== names.length) return false;
    return attempt("commit", () => Creator.commit()) === true;
  }
  // The reload of the game's own way back: for makeup, which nothing else takes off. The colours follow once it has ended.
  function restore() {
    attempt("cancel", () => Creator.cancel());
    creator = false;
    clearTimeout(colours); colours = null;
    if (Object.keys(picked()).length) colours = setTimeout(() => {
      colours = null;
      if (!hold(true)) return;
      const own = picked();
      if (open) for (const name of Object.keys(own)) if (latest && latest[name]) own[name] = latest[name]; // tried in the meantime
      attempt("colours", () => Creator.applyPatch(own));
      if (open) return; // sat down again: the session goes on
      attempt("commit", () => Creator.commit()); creator = false;
    }, COLOURS_MS);
  }
  function release() {
    clearTimeout(redo); redo = null;
    if (!creator) return;
    if (before && ![...tried].some((name) => MAKEUP.includes(name)) && putBack()) creator = false; else restore();
    tried.clear();
  }
  // The makeup colours are in a look, but not among the options applyPatch knows: they go in through importLook, as fh-creator does. Then
  // the whole change goes that way: an import of the look as it is now would undo whatever applyPatch still has in its queue.
  const isPaint = (name) => MAKEUP.includes(name) && !(attempt("schema", () => Creator.getSchema()) || { categories: {} }).categories[name];
  function paintOf(patch) {
    if (!patch || typeof patch !== "object" || !Object.keys(patch).length) return true;
    if (!Object.keys(patch).some(isPaint)) return attempt("patch", () => Creator.applyPatch(patch)) > 0;
    const now = attempt("look", () => Creator.exportLook());
    if (!now) return false;
    const next = { ...now, presets: { ...(now.presets || {}) } };
    for (const [name, value] of Object.entries(patch)) {
      if (name === "facialHair" || name === "facialHairColor") next[name] = value;
      else if (value) next.presets[name] = value;
      else delete next.presets[name];
    }
    return attempt("paint", () => Creator.importLook(next)) === true;
  }
  const paint = (patch) => { for (const name of Object.keys(patch || {})) tried.add(name); return paintOf(patch); };
  // The try on the body. Makeup cannot be taken off by a change: reset puts the look back as it was and then what is still picked.
  const RESTORES = 700; // ms: the game puts the old look back on its own time
  function preview({ patch, reset }) {
    latest = patch;
    if (reset) { clearTimeout(redo); if (creator) restore(); tried.clear(); redo = setTimeout(() => { redo = null; if (open && hold(true)) paint({ ...picked(), ...latest }); }, RESTORES); }
    else if (!redo && hold(true)) paint(patch);
  }

  // What the page shows beside the body: the options the game offers for the barber, and what is worn right now.
  function catalog() {
    const schema = attempt("schema", () => Creator.getSchema()), state = attempt("state", () => Creator.getState()), look = attempt("look", () => Creator.exportLook()) || {};
    if (!schema || !state) return null;
    const current = { ...state.selections, facialHair: state.facialHair || "", facialHairColor: state.facialHairColor || "" };
    for (const name of MAKEUP) if (look.presets && look.presets[name]) current[name] = look.presets[name];
    const given = schema.categories || {}, categories = {};
    for (const name of BARBER) if (given[name]) categories[name] = given[name].options || [];
    return { gender: schema.gender, categories, current };
  }
  function start() {
    open = true;
    room.choose();
    lease = attempt("controls", () => input.controls.acquire({ resource: NAME, id: "screen" }));
    Events.emit("fh-hud:cover", JSON.stringify({ held: true }));
    maps = (attempt("map", () => Hud.groups()) || []).filter((g) => MAPS.test(g) && attempt("map", () => Hud.hideGroup(g)) === true);
    names = attempt("names", () => Nametags.isVisible()) === true;
    if (names) attempt("names", () => Nametags.setVisible(false));
    attempt("chat", () => Chat.setUIVisible(false));
    attempt("menu", () => Game.setF9MenuEnabled(false)); // it would open under the page
    quiet();
    watch = setInterval(() => { quiet(); if (attempt("state", () => LocalPlayer.stateInfo.isDead()) === true) close(); }, 500);
  }
  function close(told) {
    if (!open) return;
    open = false; waiting = null;
    clearInterval(watch);
    release(); // what was only tried goes back the way it was; what was paid for is committed already
    toPage("hide");
    attempt("focus", () => Web.focusView(view, false));
    attempt("hide", () => Web.hideView(view));
    room.leave();
    attempt("camera", () => CreatorPreview.restoreCamera());
    if (lease) attempt("controls", () => lease.release());
    lease = null;
    for (const g of maps) attempt("map", () => Hud.showGroup(g));
    maps = [];
    if (names) attempt("names", () => Nametags.setVisible(true));
    attempt("chat", () => Chat.setUIVisible(true));
    attempt("menu", () => Game.setF9MenuEnabled(true));
    Events.emit("fh-hud:cover", JSON.stringify({ held: false }));
    if (told !== true) server("closed");
  }

  function show(data, token, tries = 0) {
    if (token !== openToken) return;
    if (!make()) return server("closed");
    if (data.kind === "barber" && (!hold(true) || !(data.catalog = catalog()))) {
      // Another creator script can be finishing its session as this request arrives.
      // Give that session a moment to release, instead of making the first click fail.
      // The session is kept while the options are still being built.
      if (tries < 6) { openRetry = setTimeout(() => { openRetry = null; show(data, token, tries + 1); }, 250); return; }
      release();
      return server("busy");
    }
    if (data.kind === "barber") {
      if (colours) { clearTimeout(colours); colours = null; const own = picked(); attempt("colours", () => Creator.applyPatch(own)); Object.assign(data.catalog.current, own); }
      before = { ...data.catalog.current };
    }
    if (!open) start();
    toPage("open", data);
    Web.showView(view);
    Web.focusView(view);
    attempt("cursor", () => { const s = Web.getScreenSize(); Game.setCursorPosition(s.width / 2, s.height / 2); });
  }
  Events.on(`${NAME}:open`, (raw) => {
    if (openRetry) clearTimeout(openRetry);
    openRetry = null;
    show(parse(raw), ++openToken);
  });
  for (const name of ["model", "bought", "done"]) Events.on(`${NAME}:${name}`, (raw) => { if (open) toPage(name, parse(raw)); });
  // Paid for and written down by the server: it goes on the body and stays, also when the window has been closed in the meantime.
  Events.on(`${NAME}:apply`, (raw) => {
    const { patch } = parse(raw);
    clearTimeout(redo); redo = null;
    if (before) Object.assign(before, patch);
    const done = hold(true) && paintOf({ ...patch, ...(patch.hairStyle ? picked() : {}) }) && attempt("commit", () => Creator.commit()) === true;
    // A failed commit still owns the preview session: cancel it so nothing unpaid stays on; the server then puts the look on itself.
    if (done) { creator = false; tried.clear(); } else { release(); server("unapplied"); }
    if (open) toPage("applied", { patch });
  });
  Events.on(`${NAME}:error`, (raw) => { const data = parse(raw); if (open) toPage("error", data); else attempt("notice", () => Game.notify(String(data.message || ""))); });
  Events.on(`${NAME}:close`, () => { if (openRetry) clearTimeout(openRetry); openRetry = null; openToken++; release(); close(true); });
  Events.on("resourceStop", (name) => { if (name === NAME) { if (openRetry) clearTimeout(openRetry); openRetry = null; openToken++; release(); close(true); prompt.stop(); } });
  server("hello");
})();
