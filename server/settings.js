"use strict";
// data/fh-clothing.json. Whatever is missing or wrong gets the value it comes with.
const { LANGUAGES } = require("./lang.js");
const DEFAULTS = {
  language: "en",          // en, it, fr, de, es, pt or el
  shops: [], wardrobes: [], barbers: [],
  shopNpc: "AugustusHill", barberNpc: "CalliopeSnelling", // who stands at a place added from now on; false: nobody
  priceMultiplier: 1,      // on every price
  prices: {},              // the price of one piece: { "Outfit_008_Basic": 500 }
  hide: ["Outfit_001_*"],  // never sold; * stands for anything
  names: {},               // a name of your own for one piece: { "Outfit_008_Basic": "Grey jumper" }
  maxBasket: 20, maxOutfits: 12, wardrobeSpace: 100,
  wardrobeAnywhere: false, // /wardrobe opens it wherever the player is
  // The barber: one price for every change, or a price of its own for a category (barber.js knows them).
  barber: true,            // false: no barber at all
  barberPrice: 25, barberPrices: {}, barberTabs: null, barberAnywhere: false,
};
const between = (v, min, max, fallback) => { const n = Number(v); return Number.isFinite(n) && v !== null && v !== "" ? Math.max(min, Math.min(max, n)) : fallback; };
const object = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v : {});
const pointsOf = (v) => (Array.isArray(v) ? v : []).filter((p) => p && p.name && [p.x, p.y, p.z].every(Number.isFinite));
const npcOf = (v, fallback) => (v === false || v === null || v === "" ? null : /^[A-Za-z0-9_]{1,64}$/.test(String(v === undefined ? fallback : v)) ? String(v === undefined ? fallback : v) : fallback);
function parse(raw) {
  const given = object(raw);
  return {
    language: LANGUAGES.includes(String(given.language).toLowerCase()) ? String(given.language).toLowerCase() : DEFAULTS.language,
    shops: pointsOf(given.shops || given.points), wardrobes: pointsOf(given.wardrobes), barbers: pointsOf(given.barbers), // "points": the shops of version 1
    shopNpc: npcOf(given.shopNpc, DEFAULTS.shopNpc), barberNpc: npcOf(given.barberNpc, DEFAULTS.barberNpc),
    priceMultiplier: between(given.priceMultiplier, 0, 1000, 1), prices: object(given.prices), names: object(given.names),
    hide: (Array.isArray(given.hide) ? given.hide : DEFAULTS.hide).map(String),
    maxBasket: Math.trunc(between(given.maxBasket, 1, 40, DEFAULTS.maxBasket)), maxOutfits: Math.trunc(between(given.maxOutfits, 1, 40, DEFAULTS.maxOutfits)),
    wardrobeSpace: Math.trunc(between(given.wardrobeSpace, 1, 500, DEFAULTS.wardrobeSpace)), wardrobeAnywhere: given.wardrobeAnywhere === true,
    barber: given.barber !== false,
    barberPrice: Math.max(1, Math.round(between(given.barberPrice, 1, 100000, DEFAULTS.barberPrice))),
    barberPrices: object(given.barberPrices),
    barberTabs: Array.isArray(given.barberTabs) ? given.barberTabs.map(String) : null,
    barberAnywhere: given.barberAnywhere === true,
  };
}
const matches = (rule, id) => new RegExp(`^${rule.split("*").map((s) => s.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*")}$`, "i").test(id);
const NEVER = ["Back_103_Legendary"]; // in the game's data, but it gives up putting it on
// What is for sale: [{ id, slot, price, name? }]. known(id): the game has it.
function forSale(pieces, settings, slotOf, known) {
  return pieces.filter(([id]) => !NEVER.includes(id) && known(id) && !settings.hide.some((rule) => matches(rule, id))).map(([id, worth]) => {
    const own = Number(settings.prices[id]), price = Math.max(1, Math.round(Number.isFinite(own) && own > 0 ? own : worth * settings.priceMultiplier));
    return { id, slot: slotOf(id), price, ...(settings.names[id] ? { name: String(settings.names[id]).slice(0, 40) } : {}) };
  });
}
module.exports = { DEFAULTS, parse, forSale };
