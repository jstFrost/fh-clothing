"use strict";
// The page of the shop and of the wardrobe. It shows what the server says and asks; it never works out money or ownership itself.
(function () {
  const $ = (id) => document.getElementById(id);
  const send = (name, data) => { try { callEvent(name, JSON.stringify(data || {})); } catch (_) {} };
  const make = (tag, cls, ...inside) => { const n = document.createElement(tag); if (cls) n.className = cls; n.append(...inside.filter((x) => x !== null && x !== undefined)); return n; };
  const button = (cls, act, ...inside) => { const b = make("button", cls, ...inside); b.type = "button"; b.onclick = (e) => { e.stopPropagation(); act(); }; return b; };
  let W = {}; // the words, in the language of the server
  const fill = (line, values) => (Array.isArray(line) ? line[values.n === 1 ? 0 : 1] : line).replace(/\{(\w+)\}/g, (all, name) => (name in values ? String(values[name]) : all));
  const SLOTS = ["Outfit", "Back", "Head", "Face", "Neck", "Hand"];
  const SORTS = [(a, b) => a.price - b.price, (a, b) => b.price - a.price, (a, b) => nameOf(a.id).localeCompare(nameOf(b.id), W.locale)];
  const HOUSES = ["Gryffindor", "Hufflepuff", "Ravenclaw", "Slytherin"], TALL = { dist: 405, height: 65, pitch: -4, fov: 36 }, CLOSE = { dist: 175, height: 74, pitch: -2, fov: 28 };
  const BUSY_MS = 15000;
  let tried = null, data = null, model = null, tab = "", sort = 0, trying = {}, basket = [], renaming = null, sure = null, zoom = 1, busyTimer = 0, noticeTimer = 0;

  const gold = (n) => `${Math.round(n).toLocaleString(W.locale)} G`;
  const parts = (id) => { const [slot, num] = id.split("_"); return { slot, num }; };
  const nameOf = (id) => { const { slot, num } = parts(id); return data.names[id] || data.names[`${slot}_${num}`] || `${W.one[slot] || slot} ${num}`; };
  function picture(id, cls) {
    const { slot, num } = parts(id), look = `${slot}_${num}`, body = data.body.toUpperCase(), other = body === "F" ? "Female" : "Male", house = HOUSES.find((h) => h.toLowerCase() === data.house.toLowerCase()) || HOUSES[0];
    const file = [`${look}_${body}_${house}`, `${look}_${body}`, `${look}_${other}`, look, `${look}_${body}_${HOUSES[0]}`].find((f) => ICONS.has(f));
    if (!file) return make("span", `blank ${cls || ""}`);
    const img = make("img", cls); img.loading = "lazy"; img.alt = ""; img.src = `icons/UI_T_GA_${file}.webp`;
    return img;
  }
  const isShop = () => data.kind === "shop";

  // ---- the camera: the body stands in the middle of what the panels leave free
  function camera() {
    const close = ["Head", "Face", "Neck"].includes(tab), { dist, height, pitch, fov } = close ? CLOSE : TALL, d = dist * zoom;
    const off = 1 - ($("left").getBoundingClientRect().right + $("right").getBoundingClientRect().left) / innerWidth;
    send("camera", { dist: d, height, pitch, fov, shift: -off * d * Math.tan((fov * Math.PI) / 360) });
  }
  let from = null, turned = 0, frame = 0;
  const stage = $("stage");
  stage.onpointerdown = (e) => { from = e.clientX; stage.setPointerCapture(e.pointerId); stage.className = "held"; };
  stage.onpointermove = (e) => { if (from === null) return; turned += (from - e.clientX) * 0.4; from = e.clientX; if (!frame) frame = requestAnimationFrame(() => { frame = 0; send("turn", { by: turned }); turned = 0; }); };
  stage.onpointerup = stage.onpointercancel = () => { from = null; stage.className = ""; };
  stage.onwheel = (e) => { zoom = Math.max(0.5, Math.min(1.35, zoom * (e.deltaY > 0 ? 1.08 : 1 / 1.08))); camera(); };

  // ---- asking
  const say = (text) => { $("notice").textContent = text || ""; clearTimeout(noticeTimer); noticeTimer = setTimeout(() => { $("notice").textContent = ""; }, 5000); };
  const free = () => { clearTimeout(busyTimer); document.body.classList.remove("busy"); };
  const busy = () => document.body.classList.contains("busy");
  function ask(name, more) { if (busy()) return; document.body.classList.add("busy"); clearTimeout(busyTimer); busyTimer = setTimeout(free, BUSY_MS); send(name, more); }

  // ---- the shop
  const priced = (id) => { const one = data.goods.find((g) => g.id === id); return one ? one.price : 0; };
  function pick(one) {
    if (busy()) return;
    const on = trying[one.slot] === one.id;
    trying = { ...trying, [one.slot]: on ? null : one.id };
    basket = basket.filter((id) => !(on ? id === one.id : parts(id).slot === one.slot && !kept.has(id)));
    if (!on && !basket.includes(one.id)) { if (basket.length < model.basket) basket.push(one.id); else say(W.basketFull); }
    send("try", { wear: { [one.slot]: trying[one.slot] } });
    draw(true);
  }
  // A piece stays in the basket when another of the same kind is tried, once it was marked with "Keep".
  const kept = new Set();
  function drawShop() {
    const words = $("search").value.trim().toLowerCase(), owned = new Set(model.owned);
    const list = data.goods.filter((g) => g.slot === tab && (!words || nameOf(g.id).toLowerCase().includes(words))).sort(SORTS[sort]);
    $("sort").textContent = W.sorts[sort];
    $("list").className = "grid";
    $("list").replaceChildren(...list.map((g) => {
      const on = trying[tab] === g.id, tag = on ? W.wearing : basket.includes(g.id) ? W.inBasket : owned.has(g.id) ? W.owned : "";
      const b = button(`piece ${on ? "on" : ""}`, () => pick(g), picture(g.id), make("span", "", nameOf(g.id)), tag ? make("i", "", tag) : make("b", "", gold(g.price)));
      b.title = nameOf(g.id); b.setAttribute("aria-pressed", String(on));
      return b;
    }), ...(list.length ? [] : [make("p", "empty", words ? W.noMatch : W.noneSold)]));
    $("side").textContent = W.basket; $("right").classList.toggle("none", !basket.length);
    $("money").textContent = gold(model.cash);
    $("rows").replaceChildren(...basket.map((id) => {
      const { slot } = parts(id), on = trying[slot] === id, stays = kept.has(id);
      const keep = on && !stays ? button("", () => { kept.add(id); draw(true); }, W.keep) : null;
      if (keep) keep.title = W.keepWhy;
      const out = button("", () => { kept.delete(id); if (on) pick({ id, slot }); else { basket = basket.filter((x) => x !== id); draw(true); } }, "×");
      out.title = W.takeOff;
      return make("div", "row", picture(id), make("div", "", nameOf(id), make("small", "", gold(priced(id)))), make("span", "", keep, out));
    }));
    const total = basket.reduce((t, id) => t + priced(id), 0);
    $("sum").className = "sum"; $("sum").replaceChildren(make("span", "", W.total), make("span", "", gold(total)));
    const pay = (how, label, has, where) => { const b = button(`btn ${how === "cash" ? "go" : ""}`, () => { tried = { ...trying }; ask("buy", { ids: basket, pay: how }); }, label, make("small", "", fill(where, { n: gold(has) }))); b.disabled = !basket.length || has < total; return b; };
    const ways = [pay("cash", W.payCash, model.cash, W.onYou), ...(model.bank === null ? [] : [pay("bank", W.payBank, model.bank, W.inBank)])];
    $("act").replaceChildren(ways.length > 1 ? make("div", "pay", ...ways) : ways[0]);
  }

  // ---- the wardrobe: a click on an outfit puts it on, a click on a piece moves it between the bag and the wardrobe
  const PENCIL = '<svg viewBox="0 0 16 16"><path d="M3 13l.7-3L10.600 3.100l2.300 2.300L6 12.300z"/></svg>', CROSS = '<svg viewBox="0 0 16 16"><path d="M4 4l8 8M12 4l-8 8"/></svg>';
  function icon(drawing, title, act) { const b = button("icon", act); b.innerHTML = drawing; b.title = title; b.setAttribute("aria-label", title); return b; }
  function outfit(one, index) {
    const gone = one.pieces.filter((p) => p.where === "missing"), ready = !one.on && !gone.length, box = make("div", `outfit ${one.on ? "on" : gone.length ? "not" : ""}`);
    if (ready) {
      const wear = () => { if (renaming === null) ask("wear", { index }); };
      box.tabIndex = 0; box.setAttribute("role", "button"); box.onclick = wear; box.onkeydown = (e) => { if (e.key === "Enter" && e.target === box) wear(); };
    }
    let name = make("b", "", one.name);
    if (renaming === index) {
      name = make("input", "field"); name.maxLength = 28; name.value = one.name; name.onclick = (e) => e.stopPropagation();
      name.onkeydown = (e) => { if (e.key === "Enter") { const v = name.value.trim(); renaming = null; draw(true); if (v && v !== one.name) ask("rename", { index, name: v }); } if (e.key === "Escape") { e.stopPropagation(); renaming = null; draw(true); } };
      setTimeout(() => { name.focus(); name.select(); });
    }
    const remove = sure === index ? button("btn sure", () => ask("remove", { index }), W.removeSure) : icon(CROSS, W.remove, () => { sure = index; renaming = null; draw(true); });
    box.append(make("div", "top", name, renaming === index ? null : icon(PENCIL, W.rename, () => { renaming = index; sure = null; draw(true); }), make("small", "", one.on ? W.wearing : ""), remove),
      make("div", "looks", ...one.pieces.map((p) => { const i = picture(p.itemId, p.where === "missing" ? "gone" : ""); i.title = nameOf(p.itemId) + (p.where === "missing" ? `, ${W.gone}` : ""); return i; })));
    if (gone.length) box.append(make("small", "lacks", fill(W.missing, { pieces: gone.map((p) => nameOf(p.itemId)).join(", ") })));
    return box;
  }
  function drawWardrobe() {
    $("new").hidden = false; $("list").className = "";
    $("list").replaceChildren(...model.outfits.map(outfit), ...(model.outfits.length ? [] : [make("p", "empty", W.noOutfits)]));
    const words = (c) => [picture(c.itemId), make("div", "", nameOf(c.itemId))];
    const part = (where, title, count, act, label) => {
      const list = model.clothes.filter((c) => c.where === where);
      return [make("p", "part", title, make("small", "", count(list.length))), ...list.map((c) => button("row move", () => ask(act, { piece: c }), ...words(c), make("em", "", label))), ...(list.length ? [] : [make("p", "empty", W.nothingKept)])];
    };
    $("side").textContent = W.yours; $("sum").replaceChildren(); $("sum").className = ""; $("act").replaceChildren(); $("right").classList.remove("none"); $("money").textContent = "";
    if (!model.keeps) { $("rows").replaceChildren(...model.clothes.map((c) => make("div", "row", ...words(c), make("em", "", c.where === "worn" ? W.wearing : "")))); return; }
    $("rows").replaceChildren(...part("bag", W.inYourBag, () => "", "keep", W.putAway), ...part("kept", W.keptHere, (n) => fill(W.of, { n, most: model.space }), "take", W.takeOut));
  }

  function draw(stay) {
    const list = $("list"), rows = $("rows"), at = [list.scrollTop, rows.scrollTop];
    $("rail").hidden = !isShop(); document.body.classList.toggle("plain", !isShop());
    $("rail").replaceChildren(...(isShop() ? SLOTS : []).map((slot) => {
      const like = (data.goods.find((g) => g.slot === slot) || {}).id || { Outfit: "Outfit_010_Basic", Back: "Back_010_Common", Head: "Head_010_Basic", Face: "Face_005_Basic", Neck: "Neck_001_Basic", Hand: "Hand_005_Basic" }[slot];
      const b = button(slot === tab ? "on" : "", () => { tab = slot; zoom = 1; draw(); camera(); }, picture(like));
      b.title = W.kinds[slot]; b.setAttribute("aria-label", W.kinds[slot]); b.setAttribute("aria-pressed", String(slot === tab));
      return b;
    }));
    $("tools").hidden = !isShop(); if (isShop()) $("new").hidden = true;
    $("title").textContent = data.title;
    $("hint").textContent = isShop() ? W.kinds[tab] : W.hintSaved;
    if (isShop()) drawShop(); else drawWardrobe();
    [list.scrollTop, rows.scrollTop] = stay ? at : [0, at[1]];
  }

  $("search").oninput = () => draw();
  $("sort").onclick = () => { sort = (sort + 1) % SORTS.length; draw(); };
  $("new").onsubmit = (e) => { e.preventDefault(); const name = $("name").value.trim(); if (!name) { say(W.needName); $("name").focus(); return; } ask("save", { name }); };
  addEventListener("keydown", (e) => { if (e.key === "Escape" && data) { e.preventDefault(); send("close"); } });
  addEventListener("resize", () => { if (data) camera(); });

  addEventListener("open", (e) => {
    W = e.detail.words;
    for (const n of document.querySelectorAll("[data-word]")) n.textContent = W[n.dataset.word];
    $("search").placeholder = W.search; $("name").placeholder = W.newName;
    data = e.detail; model = data.model; data.goods = data.goods || []; data.house = data.house || "";
    tab = "Outfit"; trying = {}; basket = []; kept.clear(); renaming = null; sure = null; zoom = 1; $("search").value = ""; $("name").value = "";
    free(); say(""); document.body.hidden = false; draw(); camera();
  });
  addEventListener("model", (e) => { if (!data) return; model = e.detail; trying = { ...model.trying }; sure = null; free(); if (renaming === null) draw(true); });
  addEventListener("bought", (e) => { tried = null; basket = basket.filter((id) => !e.detail.ids.includes(id)); kept.clear(); });
  addEventListener("done", (e) => { free(); say(e.detail.message); $("name").value = ""; });
  addEventListener("error", (e) => { if (!data || !e.detail.message) return;
    free(); say(e.detail.message);
    if (tried) { trying = tried; tried = null; send("try", { wear: trying }); draw(true); } // not sold: what they had on for the try goes back on
   });
  addEventListener("hide", () => { document.body.hidden = true; data = null; });
  send("ready");
})();
