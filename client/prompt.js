"use strict";
// hmp-interact's key at our points, readable with any language and keyboard. ArcaneMP's own font may write "?" for the key next to words that
// are not in Latin letters, or for the letter a Greek or Russian keyboard has there: then the same native prompt is shown again, put right.
// Otherwise nothing is touched, and the key itself always belongs to hmp-interact.
module.exports = function createPrompt({ name, quiet }) {
  const NEAR = 700, OFTEN_MS = 16, SELDOM_MS = 250, AGAIN_MS = 250;   // cm. Near a point it looks at every frame, so the first prompt is not seen
  const FONT = `${name}-prompt`, FILE = "ui/fonts/DejaVuSans.ttf";
  let points = [], said = "", timer = null, registered = false, again = 0;
  const attempt = (what, task) => { try { return task(); } catch (error) { console.warn(`[${name}] ${what}: ${error.message}`); return null; } };
  const quietly = (task) => { try { return task(); } catch (_) { return null; } };
  // Kept between looks (the game writes a line in its log for each request), and asked for again when a script starts or stops.
  let others = new Map();
  const other = (script) => { if (!others.has(script)) others.set(script, quietly(() => Imports.get(script))); return others.get(script); };
  for (const change of ["resourceStart", "resourceStop"]) Events.on(change, () => { others = new Map(); });
  const latin = (words) => !/[^\u0000-\u024f\u1e00-\u1eff\u2000-\u206f]/.test(words);
  // The key the player has for it: what the keyboard prints when that is Latin, else the key's own name. Null: they have none.
  function theirKey() {
    const row = quietly(() => other("hmp-lib").input.shortcuts.get("interact", "hmp-interact"));
    if (row && row.bound === false) return null;
    const key = String((row && row.key) || "f"), label = String(quietly(() => Key.getLabel(key)) || "").trim();
    const readable = label !== "" && label !== "?" && latin(label);
    return { label: readable ? label : key.toUpperCase(), readable };
  }
  function draw(at, key) {
    if (quiet()) Hud.hidePrompt();
    else if (key.readable && latin(at.text)) Hud.showPrompt(key.label, at.text, at.x, at.y, at.z + at.up);
    else Hud.showPrompt(key.label, at.text, at.x, at.y, at.z + at.up, FONT);
  }
  function look() {
    timer = null;
    const me = quietly(() => LocalPlayer.getPosition()), near = Boolean(me) && points.some((p) => Math.hypot(me.x - p.x, me.y - p.y, me.z - p.z) <= NEAR);
    const status = near ? quietly(() => other("hmp-interact").status()) : null, at = status ? points.find((p) => p.id === status.active) : null;
    const key = near ? theirKey() : null, plain = Boolean(key) && key.readable && points.every((p) => latin(p.text)), ours = Boolean(at && key) && !plain;
    const next = ours ? `${at.id} ${key.label} ${key.readable} ${quiet()}` : "", now = Date.now();
    if (ours && next !== said) {
      attempt("prompt", () => draw(at, key));
      // The keyboard changed under a prompt already there: hmp-interact writes its own again within a moment.
      again = said || at.id === last ? now + AGAIN_MS : 0;
    } else if (ours && again && now >= again) { again = 0; attempt("prompt", () => draw(at, key)); }
    said = next; last = at ? at.id : "";
    timer = setTimeout(look, near && !plain ? OFTEN_MS : SELDOM_MS);
  }
  let last = "";
  function stop() {
    if (timer !== null) clearTimeout(timer);
    timer = null; points = []; said = ""; last = ""; again = 0;
  }
  Events.on(`${name}:prompt`, (payload) => {
    const next = attempt("prompt", () => (typeof payload === "string" ? JSON.parse(payload) : payload)) || {};
    stop();
    points = (Array.isArray(next.points) ? next.points : []).filter((p) => p && p.text);
    if (!points.length) return;
    const plain = points.every((p) => latin(p.text));
    const key = theirKey();
    if ((!plain || (key && !key.readable)) && !registered) registered = attempt("font", () => { Fonts.register(FONT, FILE); return true; }) === true;
    if ((plain && (!key || key.readable)) || registered) look();
  });
  return { stop };
};
