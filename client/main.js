// fh-clothing (client): the page of the shop and of the wardrobe, and the camera in front of the character. Nothing is decided here.
(function () {
  "use strict";
  const NAME = "fh-clothing", { input } = Imports.get("hmp-lib");
  const prompt = require("./prompt.js")({ name: NAME, quiet: () => open });
  const QUIET_MS = 10000, MAPS = /minimap|compass/i;
  const SENDS = ["try", "buy", "save", "rename", "remove", "wear", "keep", "take"];
  let view = -1, ready = false, open = false, waiting = null, lease = null, watch = null, names = false, maps = [], quietAt = 0;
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
    return true;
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
    toPage("hide");
    attempt("focus", () => Web.focusView(view, false));
    attempt("hide", () => Web.hideView(view));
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

  Events.on(`${NAME}:open`, (raw) => {
    if (!make()) return server("closed");
    if (!open) start();
    toPage("open", parse(raw));
    Web.showView(view);
    Web.focusView(view);
    attempt("cursor", () => { const s = Web.getScreenSize(); Game.setCursorPosition(s.width / 2, s.height / 2); });
  });
  for (const name of ["model", "bought", "done"]) Events.on(`${NAME}:${name}`, (raw) => { if (open) toPage(name, parse(raw)); });
  Events.on(`${NAME}:error`, (raw) => { const data = parse(raw); if (open) toPage("error", data); else attempt("notice", () => Game.notify(String(data.message || ""))); });
  Events.on(`${NAME}:close`, () => close(true));
  Events.on("resourceStop", (name) => { if (name === NAME) { close(true); prompt.stop(); } });
  server("hello");
})();
