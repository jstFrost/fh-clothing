"use strict";
// The page of the shop, the wardrobe and the barber. It shows what the server says and asks; it never works out money or ownership itself.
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
  let catalog = null, cur = {}, pending = {}, tabB = ""; // the barber: what the game offers, what is worn now, what is picked and not paid for yet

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
  const isBarber = () => data.kind === "barber";

  // ---- the camera: the body stands in the middle of what the panels leave free
  function camera() {
    const close = isBarber() || ["Head", "Face", "Neck"].includes(tab), { dist, height, pitch, fov } = close ? CLOSE : TALL, d = dist * zoom;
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

  // ---- the barber: the game's own creator shows the change on the body for free; the server is asked only for the paid change.
  const MAKEUP_KEY = { makeupLip: "Lip", makeupEyeshadow: "EyeShadow", makeupEyeliner: "EyeLiner", makeupBlush: "Blush" }; // as the game writes them in its ids
  const BOTTOM = ["facialHair", "facialHairColor"];
  const cap = (w) => w.charAt(0).toUpperCase() + w.slice(1);
  const pretty = (v) => String(v).replace(/^[MF]_(?:Facial_)?/i, "").replace(/^zBase[_ ]*/i, "").replace(/_/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").trim();
  const numberOf = (v) => Number((/(\d+)[a-z]?$/i.exec(v) || [0, 0])[1]);
  const markingName = (v) => { const m = /(\d+)([a-z])$/i.exec(v); return m ? `${W.makeupStyle} ${Number(m[1])}${m[2].toUpperCase()}` : pretty(v); };
  // One drawing for each thing the barber changes: the tabs, and the options that have no picture.
  function drawing(cat, cls) { const s = make("span", cls); s.innerHTML = `<svg viewBox="0 0 512 512">${GLYPHS[cat] || ""}</svg>`; return s; }
  // What a category is now, counting what is picked and not paid for yet.
  const worn = (cat) => String((pending[cat] !== undefined ? pending[cat] : cur[cat]) || "");
  const same = (a, b) => String(a || "").toLowerCase() === String(b || "").toLowerCase();
  function options(cat) {
    const given = (catalog && catalog.categories) || {}, g = catalog && catalog.gender === 1 ? "female" : "male";
    const shades = (key) => Object.keys(LOOKS.colours).filter((k) => k.startsWith(key)).sort();
    const shade = (n) => fill(W.shade, { n });
    if (cat === "hairStyle") return (given.hairStyle || []).map((v) => ({ v, img: LOOKS.hair(v), name: `${W.makeupStyle} ${numberOf(v)}` }));
    if (cat === "hairColour") return (given.hairColour || []).map((v) => ({ v, colour: LOOKS.colours[String(v).toLowerCase()] || "#777", name: shade(numberOf(v)) }));
    if (cat === "facialHair") return (given[cat] || []).length ? [{ v: "", name: W.none }, ...given[cat].map((v) => ({ v, name: pretty(v) }))] : [];
    if (cat === "marking3") return (given[cat] || []).map((v) => ({ v, name: markingName(v) }));
    if (cat === "facialHairColor") return options("facialHair").length ? [{ v: "hair", name: W.followHair }, { v: "", name: W.ownColour }, ...shades(`haircolor${g}`).map((k) => ({ v: LOOKS.colours[k], colour: LOOKS.colours[k], name: shade(numberOf(k)) }))] : [];
    const key = MAKEUP_KEY[cat];
    return shades(`makeup${key.toLowerCase()}${g}color`).map((k) => ({ v: `Makeup${key}${cap(g)}Color${k.slice(-3)}`, colour: LOOKS.colours[k], name: shade(numberOf(k)) }));
  }
  const tabsB = () => ((data.barber && data.barber.tabs) || []).filter((t) => options(t.cat).length);
  const priceOfB = (cat, v) => (v === "" && BOTTOM.includes(cat) ? 0 : ((data.barber.tabs.find((t) => t.cat === cat) || {}).price || 0));
  // What has to be there before a colour can be seen: a beard for its colour, a make-up style for the colours (the plain ones end in "a").
  function lacks(cat) {
    if (cat === "facialHairColor" && !worn("facialHair")) return W.needBeard;
    if (MAKEUP_KEY[cat] && options("marking3").length && /^$|a$/i.test(worn("marking3"))) return W.needStyle;
    return "";
  }
  const hairHex = (value) => /^#[0-9a-f]{6}$/i.test(String(value || "")) ? String(value) : (LOOKS.colours[String(value || "").toLowerCase()] || "#6b5843");
  function toHsv(hex) {
    const r = parseInt(hex.slice(1, 3), 16) / 255, g = parseInt(hex.slice(3, 5), 16) / 255, b = parseInt(hex.slice(5, 7), 16) / 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
    let h = 0;
    if (d) h = max === r ? 60 * (((g - b) / d) % 6) : max === g ? 60 * ((b - r) / d + 2) : 60 * ((r - g) / d + 4);
    return { h: (h + 360) % 360, s: max ? d / max : 0, v: max };
  }
  function fromHsv(h, s, v) {
    const c = v * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = v - c;
    const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
    return `#${[r, g, b].map((n) => Math.round((n + m) * 255).toString(16).padStart(2, "0")).join("")}`;
  }
  // The body shows what is picked; what is not picked any more goes back to what they had. reset: see the client, makeup cannot be taken off.
  function preview(back) {
    const patch = { ...pending };
    for (const cat of back || []) if (pending[cat] === undefined) patch[cat] = cur[cat] || "";
    const reset = (back || []).some((cat) => pending[cat] === undefined && !cur[cat] && !BOTTOM.includes(cat));
    if (reset) for (const cat of back) if (!cur[cat] && !BOTTOM.includes(cat)) delete patch[cat];
    send("preview", { patch, reset });
  }
  // A colour of a beard or of make-up that is gone is not paid for.
  function drop(cats) {
    const gone = cats.filter((c) => pending[c] !== undefined);
    for (const c of gone) delete pending[c];
    for (const c of Object.keys(pending)) if (lacks(c)) { delete pending[c]; gone.push(c); }
    preview(gone);
  }
  function hairMixer() {
    const hsv = toHsv(hairHex(worn("hairColour")));
    const value = make("input", "field"), pad = make("div", "mix-pad"), hue = make("div", "mix-hue"), pin = make("i"), huePin = make("i");
    value.maxLength = 7; value.spellcheck = false; value.setAttribute("aria-label", W.mixColour);
    pad.append(pin); hue.append(huePin);
    let waiting = 0;
    const style = () => {
      value.value = fromHsv(hsv.h, hsv.s, hsv.v);
      pad.style.setProperty("--pure", `hsl(${Math.round(hsv.h)} 100% 50%)`);
      pin.style.left = `${hsv.s * 100}%`; pin.style.top = `${(1 - hsv.v) * 100}%`; huePin.style.left = `${hsv.h / 360 * 100}%`;
    };
    const paint = (commit) => {
      style();
      pending.hairColour = value.value;
      if (commit) { cancelAnimationFrame(waiting); waiting = 0; preview(); draw(true); }
      else if (!waiting) waiting = requestAnimationFrame(() => { waiting = 0; preview(); });
    };
    const part = (n) => Math.max(0, Math.min(1, n));
    const drag = (node, move) => {
      const at = (e) => { const box = node.getBoundingClientRect(); move(part((e.clientX - box.left) / box.width), part((e.clientY - box.top) / box.height)); };
      node.onpointerdown = (e) => { if (busy()) return; node.setPointerCapture(e.pointerId); at(e); paint(false); };
      node.onpointermove = (e) => { if (node.hasPointerCapture(e.pointerId)) { at(e); paint(false); } };
      node.onpointerup = (e) => { if (node.hasPointerCapture(e.pointerId)) { node.releasePointerCapture(e.pointerId); at(e); paint(true); } };
    };
    drag(pad, (x, y) => { hsv.s = x; hsv.v = 1 - y; });
    drag(hue, (x) => { hsv.h = Math.min(359, x * 360); });
    value.onchange = () => { const hex = value.value.trim(); if (/^#[0-9a-f]{6}$/i.test(hex)) { Object.assign(hsv, toHsv(hex)); paint(true); } else style(); };
    style();
    return make("div", "hair-mix", make("div", "mix-head", make("span", "soft", W.mixColour), value), pad, hue);
  }
  function face(cat, opt) {
    if (opt.img) { const i = make("img"); i.loading = "lazy"; i.alt = ""; i.src = `looks/${opt.img}.webp`; i.onerror = () => i.replaceWith(drawing(cat, "blank")); return i; }
    if (opt.colour) { const s = make("span", "blank swatch"); s.style.background = opt.colour; return s; }
    return drawing(cat === "facialHair" && opt.v === "" ? "none" : cat, "blank");
  }
  function card(opt) {
    const on = pending[tabB] !== undefined && same(pending[tabB], opt.v), now = same(cur[tabB], opt.v);
    const tag = on ? W.wearing : now ? W.current : "", price = priceOfB(tabB, opt.v);
    const b = button(`piece ${on ? "on" : ""}`, () => pickB(opt.v), face(tabB, opt), make("span", "", opt.name), tag ? make("i", "", tag) : make("b", "", price ? gold(price) : W.free));
    b.title = opt.name; b.setAttribute("aria-pressed", String(on));
    return b;
  }
  // A click picks, a second one takes it back; what they have now is nothing to pay for.
  function pickB(v) {
    if (busy()) return;
    const off = (pending[tabB] !== undefined && same(pending[tabB], v)) || same(cur[tabB], v);
    if (off) drop([tabB]); else { pending[tabB] = v; drop([]); }
    draw(true);
  }
  function drawBarber() {
    const lack = lacks(tabB), list = lack ? [] : options(tabB);
    $("list").className = "grid";
    $("list").replaceChildren(...(lack ? [make("p", "empty", lack)] : [...(tabB === "hairColour" ? [hairMixer()] : []), ...list.map(card)]));
    const cats = Object.keys(pending);
    $("side").textContent = W.changeSide; $("right").classList.remove("none"); $("money").textContent = gold(model.cash);
    $("rows").replaceChildren(...(cats.length ? cats.map((c) => {
      const opt = options(c).find((o) => same(o.v, pending[c])) || { name: pending[c], colour: hairHex(pending[c]) };
      const off = button("", () => { drop([c]); draw(true); }, "×"); // not paid for yet: it goes back the way it was
      off.title = W.takeOff;
      const price = priceOfB(c, pending[c]);
      return make("div", "row", face(c, opt), make("div", "", W.kinds[c] || c, make("small", "", price ? gold(price) : W.free)), make("span", "", off));
    }) : [make("p", "empty", W.barberHint)]));
    const total = cats.reduce((sum, c) => sum + priceOfB(c, pending[c]), 0);
    $("sum").className = "sum"; $("sum").replaceChildren(make("span", "", W.total), make("span", "", gold(total)));
    const pay = (how, label, has, where) => { const b = button(`btn ${how === "cash" ? "go" : ""}`, () => ask("change", { patch: pending, pay: how }), label, make("small", "", fill(where, { n: gold(has) }))); b.disabled = !cats.length || has < total; return b; };
    const ways = cats.length && !total
      ? [button("btn go", () => ask("change", { patch: pending, pay: "cash" }), W.applyFree)]
      : [pay("cash", W.payCash, model.cash, W.onYou), ...(model.bank === null ? [] : [pay("bank", W.payBank, model.bank, W.inBank)])];
    $("act").replaceChildren(ways.length > 1 ? make("div", "pay", ...ways) : ways[0]);
  }

  // The tabs under the title: the kinds of clothes in the shop, the things to change at the barber, none in the wardrobe.
  function tabs() {
    const list = isShop() ? SLOTS : isBarber() ? tabsB().map((t) => t.cat) : [];
    if (isBarber() && !list.includes(tabB)) tabB = list[0] || "";
    $("rail").hidden = !list.length; document.body.classList.toggle("plain", data.kind === "wardrobe");
    $("rail").style.gridTemplateColumns = isBarber() ? `repeat(${list.length}, 1fr)` : "";
    $("rail").replaceChildren(...list.map((one) => {
      const on = one === (isShop() ? tab : tabB);
      const like = isShop() && ((data.goods.find((g) => g.slot === one) || {}).id || { Outfit: "Outfit_010_Basic", Back: "Back_010_Common", Head: "Head_010_Basic", Face: "Face_005_Basic", Neck: "Neck_001_Basic", Hand: "Hand_005_Basic" }[one]);
      const b = button(on ? "on" : "", () => { if (isShop()) tab = one; else tabB = one; zoom = 1; draw(); camera(); }, isShop() ? picture(like) : drawing(one, "glyph"));
      b.title = W.kinds[one]; b.setAttribute("aria-label", W.kinds[one]); b.setAttribute("aria-pressed", String(on));
      return b;
    }));
  }
  function draw(stay) {
    const list = $("list"), rows = $("rows"), at = [list.scrollTop, rows.scrollTop];
    tabs();
    $("tools").hidden = !isShop(); if (isShop() || isBarber()) $("new").hidden = true;
    $("title").textContent = data.title;
    $("hint").textContent = isShop() ? W.kinds[tab] : isBarber() ? W.kinds[tabB] || "" : W.hintSaved;
    if (isShop()) drawShop(); else if (isBarber()) drawBarber(); else drawWardrobe();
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
    catalog = e.detail.catalog || null; cur = { ...(catalog && catalog.current) || {} }; pending = {}; tabB = "";
    free(); say(""); document.body.hidden = false; draw(); camera();
  });
  addEventListener("model", (e) => { if (!data) return; model = e.detail; trying = { ...model.trying }; sure = null; free(); if (renaming === null) draw(true); });
  addEventListener("bought", (e) => { tried = null; basket = basket.filter((id) => !e.detail.ids.includes(id)); kept.clear(); });
  addEventListener("applied", (e) => { free(); cur = { ...cur, ...e.detail.patch }; pending = {}; draw(true); });
  addEventListener("done", (e) => { free(); say(e.detail.message); $("name").value = ""; });
  addEventListener("error", (e) => { if (!data || !e.detail.message) return;
    free(); say(e.detail.message);
    if (tried) { trying = tried; tried = null; send("try", { wear: trying }); draw(true); } // not sold: what they had on for the try goes back on
   });
  addEventListener("hide", () => { document.body.hidden = true; data = null; });
  send("ready");
})();
