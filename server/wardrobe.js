"use strict";
// Outfits: lists of pieces the character owns, never things themselves, so wearing one creates nothing. With fh-inventory the clothes can also
// be kept here, out of the bag.
const { SLOTS, slotOf, same, exact } = require("./fitting.js");
const { Refusal } = require("./lang.js");
const BOX = "wardrobe";
const nameOf = (value) => String(value || "").normalize("NFKC").replace(/[\u0000-\u001f\u007f<>]/g, "").replace(/\s+/g, " ").trim().slice(0, 28);

module.exports = function createWardrobe({ rows, boxes, store, characterId, put, most, space, warn, wait = (ms) => new Promise((done) => setTimeout(done, ms)) }) {
  const kept = async (player) => (boxes() ? (await boxes().list(player, BOX)).filter((i) => slotOf(i.itemId)).map(exact) : []);
  const clothes = (player) => rows(player).filter((r) => slotOf(r.itemId));
  const wornNow = (player) => Object.fromEntries(clothes(player).filter((r) => r.equipped).map((r) => [slotOf(r.itemId), exact(r)]));

  // A piece sold and bought again is another one that looks the same: it counts.
  const like = (a, b) => Boolean(a && b) && String(a.itemId).toLowerCase() === String(b.itemId).toLowerCase();
  // Exactly these pieces and nothing else.
  const isOn = (pieces, worn) => SLOTS.every((s) => (pieces[s] ? like(pieces[s], worn[s]) : !worn[s]));
  // The piece of an outfit among what they own: on them, in the bag or in the wardrobe. Null: they do not have it.
  function locate(one, mine, away) {
    const on = mine.find((r) => r.equipped && like(r, one));
    if (on) return { ...exact(on), where: "worn" };
    for (const fits of [same, like]) {
      const bag = mine.find((r) => fits(r, one)), kept = !bag && away.find((k) => fits(k, one));
      if (bag || kept) return { ...exact(bag || kept), where: bag ? "bag" : "kept" };
    }
    return null;
  }

  async function outfits(player) {
    const saved = await store.get(characterId(player));
    return (Array.isArray(saved) ? saved : []).filter((o) => o && o.name && o.pieces && typeof o.pieces === "object");
  }
  async function model(player) {
    const away = await kept(player), mine = clothes(player), worn = wornNow(player);
    return {
      outfits: (await outfits(player)).map(({ name, pieces }) => ({ name, on: isOn(pieces, worn), pieces: SLOTS.filter((s) => pieces[s]).map((s) => ({ slot: s, ...(locate(pieces[s], mine, away) || { ...exact(pieces[s]), where: "missing" }) })) })),
      clothes: [...mine.map((r) => ({ slot: slotOf(r.itemId), ...exact(r), where: r.equipped ? "worn" : "bag" })), ...away.map((k) => ({ slot: slotOf(k.itemId), ...k, where: "kept" }))],
      keeps: Boolean(boxes()), space, most,
    };
  }

  async function save(player, given) {
    const list = await outfits(player), pieces = wornNow(player), name = nameOf(given);
    if (!Object.keys(pieces).length) throw new Refusal("nothingOn");
    if (!name) throw new Refusal("needName");
    if (list.some((o) => o.name.toLowerCase() === name.toLowerCase())) throw new Refusal("sameName");
    const twin = list.find((o) => isOn(o.pieces, pieces));
    if (twin) throw new Refusal("twin", { name: twin.name });
    if (list.length >= most) throw new Refusal("tooManyOutfits", { n: most });
    list.push({ name, pieces });
    await store.set(characterId(player), list);
  }
  async function rename(player, index, given) {
    const list = await outfits(player), name = nameOf(given);
    if (!list[index]) throw new Refusal("outfitGone");
    if (!name) throw new Refusal("needName");
    if (list.some((o, i) => i !== index && o.name.toLowerCase() === name.toLowerCase())) throw new Refusal("sameName");
    list[index] = { ...list[index], name };
    await store.set(characterId(player), list);
  }
  async function remove(player, index) {
    const list = await outfits(player);
    if (!list[index]) throw new Refusal("outfitGone");
    list.splice(index, 1);
    await store.set(characterId(player), list);
  }

  // The server's inventory says a piece is off a moment after the game has done it.
  async function putAway(player, piece) {
    for (let n = 0; clothes(player).some((r) => same(r, piece) && r.equipped) && n < 20; n++) await wait(100);
    await boxes().put(player, BOX, piece, space);
  }
  // pieces: { slot: piece | null }. What comes off goes back in the wardrobe. Returns how many pieces were not there.
  async function change(player, pieces) {
    const before = wornNow(player), away = await kept(player), wear = {}, taken = [];
    let missing = 0;
    for (const [slot, piece] of Object.entries(pieces)) {
      if (!piece) { if (before[slot]) wear[slot] = null; continue; }
      if (same(before[slot], piece)) continue;
      if (clothes(player).some((r) => same(r, piece))) { wear[slot] = exact(piece); continue; }
      if (!away.some((k) => same(k, piece))) { missing += 1; continue; }
      await boxes().take(player, BOX, piece, SLOTS.length);
      taken.push(piece); wear[slot] = exact(piece);
    }
    const off = [];
    let failed = 0;
    for (const [slot, piece] of Object.entries(wear)) {
      try { await put(player, slot, piece); if (before[slot]) off.push(before[slot]); } catch (error) { failed += 1; warn(`${slot}: ${error.message}`); if (piece && taken.some((t) => same(t, piece))) off.push(piece); }
    }
    let full = false;
    if (boxes()) for (const piece of off) { try { await putAway(player, piece); } catch (error) { full = true; warn(`${piece.itemId} stays in the bag: ${error.message}`); } }
    return { missing, failed, full };
  }
  // All of it or nothing: with a piece missing they stay as they are.
  async function wear(player, index) {
    const one = (await outfits(player))[index];
    if (!one) throw new Refusal("outfitGone");
    if (isOn(one.pieces, wornNow(player))) throw new Refusal("already", { name: one.name });
    const mine = clothes(player), away = await kept(player), found = SLOTS.map((slot) => [slot, one.pieces[slot] ? locate(one.pieces[slot], mine, away) : null]);
    const n = found.filter(([slot, piece]) => one.pieces[slot] && !piece).length;
    if (n) throw new Refusal("missing", { n });
    return change(player, Object.fromEntries(found.map(([slot, piece]) => [slot, exact(piece)])));
  }
  async function keep(player, piece) { if (!boxes()) throw new Refusal("noKeeping"); await boxes().put(player, BOX, exact(piece), space); }
  async function take(player, piece) { if (!boxes()) throw new Refusal("noKeeping"); await boxes().take(player, BOX, exact(piece)); }
  return { model, save, rename, remove, wear, keep, take };
};
module.exports.nameOf = nameOf;
