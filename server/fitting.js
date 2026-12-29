"use strict";
// Trying clothes on. A piece is lent and really worn, so the game takes off what was there and fits the hair under a hat. When the game is
// slow, or lending is not possible, the piece is drawn on the body instead. Every slot goes on its own towards the last thing asked for.
//
// A lent piece is always known by its item id AND its variation, which is chosen here: it is written down before it exists, so there is no
// moment in which a crash or a leaving player could keep it. Nothing the server does not already know to be theirs is ever given for good.
const SLOTS = ["Outfit", "Back", "Head", "Face", "Neck", "Hand"];
const slotOf = (id) => { const head = String(id || "").split("_")[0].toLowerCase(); return SLOTS.find((s) => s.toLowerCase() === head) || null; };
// The game spells some of its pieces in another way once they are worn: "BAck_103_Legendary".
const same = (a, b) => Boolean(a && b) && String(a.itemId).toLowerCase() === String(b.itemId).toLowerCase() && (a.variation || "") === (b.variation || "");
const exact = (item) => (item && item.itemId ? { itemId: item.itemId, variation: item.variation || "" } : null);

const SETTLES = 600; // ms

// lends(player): clothes can be lent, that is, the inventory keeps them hidden and out of what it saves.
// hide(player, pieces): what is lent now. record(characterId, saved | null): kept through a crash. rows(player): what is really theirs.
module.exports = function createFitting({ lends, hide, record, rows, characterId, newVariation, warn, wait = (ms) => new Promise((done) => setTimeout(done, ms)), poll = 40, longest = 3000 }) {
  const call = (run) => new Promise((done, failed) => { run((error, result) => (error ? failed(Object.assign(new Error(error.message || error.code || "refused"), { code: error.code })) : done(result))); });
  const inTime = (promise) => Promise.race([promise, wait(longest * 2).then(() => { throw new Error("the game did not answer"); })]);
  const worn = (player) => { try { return player.gear.equipped() || {}; } catch (_) { return {}; } };
  const listed = (player) => { try { return player.inventory.list() || []; } catch (_) { return []; } };
  const wears = (player, slot, item) => same(exact(worn(player)[slot]), item);
  const alive = (player, s) => !s.over && player.connected !== false && characterId(player) === s.character;
  const dress = (player, change) => inTime(call((done) => player.gear.apply(Object.fromEntries(Object.entries(change).map(([slot, item]) => [slot, item ? (item.variation ? { itemId: item.itemId, variation: item.variation } : item.itemId) : null])), (error, result) => {
    const bad = result && (result.changes || []).find((c) => c && c.ok === false);
    done(error || bad || null, result);
  })));
  const put = (player, slot, item) => dress(player, { [slot]: item });
  // The inventory hears what is worn about a quarter of a second after the game. Whatever is changed in it before that is sent to the game
  // with the old marks, and the body keeps showing what was taken off. A piece spelled in two ways is never marked, so not for ever.
  async function heard(player, slots) {
    const agrees = (slot) => { const on = worn(player)[slot], row = listed(player).find((r) => r.equipped && slotOf(r.itemId) === slot); return on ? same(row, on) : !row; };
    for (let waited = 0; waited < SETTLES && player.connected !== false && !slots.every(agrees); waited += poll) await wait(poll);
  }
  // The game has done what the inventory was told.
  const arrived = (player, result) => Promise.race([Promise.resolve(result && player.inventory.waitForRevision ? player.inventory.waitForRevision(result.revision) : null).catch(() => {}), wait(longest / 2)]);
  const draw = (player, s, slot, id) => {
    if ((s.drawn[slot] || "") === (id || "")) return;
    try { player.setCosmetic(`Clothing${slot}`, id ? { gear: id } : null); s.drawn[slot] = id || ""; } catch (error) { warn(`${slot}: ${error.message}`); }
  };

  function start(player) {
    const base = {}, games_ = {}, own = rows(player), on = worn(player);
    for (const slot of SLOTS) {
      const row = own.find((r) => r.equipped && slotOf(r.itemId) === slot);
      base[slot] = exact(row);
      // The game puts a robe on by itself when they have none on. The inventory does not know it, and it is not given: it is only put on again.
      if (!row && on[slot]) games_[slot] = exact(on[slot]);
    }
    return { character: characterId(player), base, games: games_, lent: [], now: {}, drawn: {}, wanted: {}, running: {}, used: {}, over: false, ending: false, touched: false };
  }
  const tell = async (player, s) => { hide(player, s.lent); await record(s.character, s.lent.length || s.touched ? { lent: s.lent, base: s.base } : null); };

  // Until the row is gone. The game keeps what is worn, so it comes off first.
  async function takeBack(player, item) {
    for (let n = 0; n < 6; n++) {
      if (player.connected === false) return false;
      if (!listed(player).some((r) => same(r, item))) return true;
      const slot = slotOf(item.itemId);
      if (wears(player, slot, item)) await put(player, slot, null).catch(() => {});
      try { await inTime(call((done) => player.inventory.remove(item.itemId, 1, { variation: item.variation }, done))); } catch (error) { if (n === 5) warn(`a lent ${item.itemId} could not be taken back: ${error.message}`); }
      if (!listed(player).some((r) => same(r, item))) return true;
      await wait(poll * 5);
    }
    return false;
  }
  async function giveUp(player, s, item) {
    if (!(await takeBack(player, item))) return false;
    s.lent = s.lent.filter((one) => !same(one, item));
    await tell(player, s);
    return true;
  }

  async function lend(player, s, slot, id) {
    const item = { itemId: id, variation: newVariation() }, last = s.lent.filter((one) => slotOf(one.itemId) === slot);
    s.lent = [...s.lent, item]; s.touched = true;
    await tell(player, s); // before it exists
    if (!alive(player, s)) return false;
    // Given first and put on after: given as worn, it loses against the piece that is still on.
    await arrived(player, await inTime(call((done) => player.inventory.patch([{ op: "give", itemId: id, count: 1, variation: item.variation, identified: true }], {}, done))));
    for (let n = 0; n < 3 && alive(player, s) && !wears(player, slot, item); n++) {
      if (n) await wait(poll * 4);
      await put(player, slot, item).catch((error) => { if (n === 2) warn(`${id}: ${error.message}`); });
    }
    if (last.length && alive(player, s)) { await heard(player, [slot]); for (const one of last) await giveUp(player, s, one); }
    return wears(player, slot, item);
  }
  // What they came with, in all these slots at once. A robe of the game's own may not come back: then there is nothing there, as in their bag.
  async function back(player, s, slots) {
    const change = Object.fromEntries(slots.map((slot) => [slot, s.base[slot] || s.games[slot] || null]));
    if (!slots.length) return;
    await dress(player, change).catch(async () => {
      for (const slot of slots) if (!same(exact(worn(player)[slot]), change[slot]) && (change[slot] || worn(player)[slot])) await put(player, slot, change[slot]).catch(async (error) => { if (s.base[slot]) warn(`${slot} of before: ${error.message}`); else await put(player, slot, null).catch(() => {}); });
    });
  }

  async function change(player, s, slot, id) {
    const theirs = id && rows(player).find((r) => r.itemId === id); // the game mixes up two of the same: their own is worn
    if (!lends(player)) return draw(player, s, slot, id);
    if (theirs || !id) {
      s.touched = true; await tell(player, s);
      if (!alive(player, s)) return;
      let on = true;
      if (theirs) await put(player, slot, exact(theirs)).catch((error) => { on = false; warn(`${slot}: ${error.message}`); }); else await back(player, s, [slot]);
      const lent = s.lent.filter((o) => slotOf(o.itemId) === slot);
      if (lent.length) { await heard(player, [slot]); for (const one of lent) await giveUp(player, s, one); }
      return draw(player, s, slot, on ? "" : id);
    }
    let on = false;
    try { on = await lend(player, s, slot, id); } catch (error) { warn(`${id} is only drawn: ${error.message}`); }
    if (!on && alive(player, s)) await put(player, slot, null).catch(() => {}); // or it would be drawn over what they have on
    if (alive(player, s)) draw(player, s, slot, on ? "" : id);
  }

  // wanted: { slot: id } to try, { slot: null } for what they came with. Resolves when nothing is left to change.
  function want(player, s, wanted) {
    if (s.over || s.ending) return Promise.resolve();
    for (const [slot, id] of Object.entries(wanted)) if (SLOTS.includes(slot)) s.wanted[slot] = id || null;
    const run = async (slot) => {
      while (alive(player, s) && !s.ending && (s.now[slot] || null) !== (s.wanted[slot] || null)) {
        const id = s.wanted[slot] || null;
        try { await change(player, s, slot, id); } catch (error) { warn(`${slot}: ${error.message}`); }
        s.now[slot] = id; s.used[slot] = true;
      }
    };
    for (const slot of SLOTS) if (!s.running[slot] && (s.now[slot] || null) !== (s.wanted[slot] || null)) s.running[slot] = run(slot).finally(() => { delete s.running[slot]; });
    return Promise.all(Object.values(s.running));
  }

  // Everything as it was. True when every lent piece is back: only then may anything be sold or stored.
  async function end(player, s) {
    s.ending = true;
    await Promise.all(Object.values(s.running));
    if (!alive(player, s)) return false;
    const slots = SLOTS.filter((slot) => s.used[slot]);
    if (lends(player) && slots.length) {
      await back(player, s, slots);
      if (s.lent.length) {
        await heard(player, slots);
        const there = s.lent.filter((one) => listed(player).some((r) => same(r, one)));
        // All in one change. Whatever does not go is asked for one by one below.
        if (there.length) await inTime(call((done) => player.inventory.patch(there.map((one) => ({ op: "remove", itemId: one.itemId, count: 1, variation: one.variation })), {}, done))).then((result) => arrived(player, result)).catch(() => {});
        for (const one of [...s.lent]) await giveUp(player, s, one);
      }
      await back(player, s, slots); // once more: the body is drawn again, without what is gone
    }
    if (!alive(player, s)) return false;
    for (const slot of SLOTS) draw(player, s, slot, "");
    if (s.lent.length) { s.ending = false; return false; }
    s.touched = false; s.used = {}; s.now = {}; s.wanted = {}; s.ending = false;
    await tell(player, s);
    return true;
  }
  // They are gone, or playing someone else. What was lent stays written down and hidden: recover() takes it from there.
  function leave(player, s) { s.over = true; if (player.connected !== false) for (const slot of SLOTS) draw(player, s, slot, ""); }

  // For a character who left in the middle of it.
  async function recover(player, character, saved) {
    const lent = (Array.isArray(saved.lent) ? saved.lent : []).map(exact).filter(Boolean), base = saved.base || {};
    hide(player, lent);
    const change_ = {};
    for (const slot of SLOTS) {
      const on = exact(worn(player)[slot]), back = exact(base[slot]);
      if (back && (!on || lent.some((one) => same(one, on))) && rows(player).some((r) => same(r, back))) change_[slot] = back;
    }
    for (const [slot, item] of Object.entries(change_)) await put(player, slot, item).catch((error) => warn(`${slot} of before: ${error.message}`));
    const left = [];
    for (const one of lent) if (!(await takeBack(player, one))) left.push(one);
    if (characterId(player) !== character) return false;
    hide(player, left);
    await record(character, left.length ? { lent: left, base } : null);
    return !left.length;
  }
  return { start, want, end, leave, recover, put };
};
Object.assign(module.exports, { SLOTS, slotOf, same, exact });
