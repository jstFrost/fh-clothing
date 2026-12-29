"use strict";
// The barber: the categories a barber shop can change, what each of them takes, and what a paid change writes down. The page previews for
// free with the game's creator; the server only checks, takes the money, and writes the change into the character's saved look, so it is
// still there next time they join and other players see it too.
const { Refusal } = require("./lang.js");

// preset: the change lives in the look's presets. Everything else is a field of the look itself. accept: what a value may be; "" takes it off.
const CATS = {
  hairStyle: { preset: true, accept: /^Hair(Male|Female)\d{3}$/i },
  // Creator accepts either one of the game swatches or a custom #rrggbb value.
  hairColour: { preset: true, accept: /^(?:HairColor(Male|Female)\d{3}|#[0-9a-f]{6})$/i },
  facialHair: { accept: /^(?:|[A-Za-z0-9_]{1,64})$/ },
  facialHairColor: { accept: /^(?:|hair|#[0-9a-f]{6})$/i },
  marking3: { preset: true, accept: /^(?:|[A-Za-z0-9_]{1,64})$/ },
  makeupLip: { preset: true, accept: /^(?:|MakeupLip(Male|Female)Color\d{3})$/i },
  makeupEyeshadow: { preset: true, accept: /^(?:|MakeupEyeShadow(Male|Female)Color\d{3})$/i },
  makeupEyeliner: { preset: true, accept: /^(?:|MakeupEyeLiner(Male|Female)Color\d{3})$/i },
  makeupBlush: { preset: true, accept: /^(?:|MakeupBlush(Male|Female)Color\d{3})$/i },
};
const DEFAULT_TABS = ["hairStyle", "hairColour", "facialHair", "facialHairColor", "makeupLip", "makeupEyeshadow", "makeupEyeliner", "makeupBlush", "marking3"];
const COLOURS = require("../ui/looks.js").colours; // the game's swatches: a colour id that is not one of them is not sold
const BEARD = ["facialHair", "facialHairColor"]; // the only ones an empty value can take off in the game

// What the shop offers, in the order the settings ask for; a name it does not know is left out.
const tabsOf = (settings) => {
  const asked = Array.isArray(settings.barberTabs) ? [...new Set(settings.barberTabs.map(String))].filter((one) => CATS[one]) : [];
  return asked.length ? asked : DEFAULT_TABS;
};
const priceOf = (cat, settings) => {
  const own = Number(settings.barberPrices && settings.barberPrices[cat]);
  return Math.max(1, Math.round(Number.isFinite(own) && own > 0 ? own : settings.barberPrice));
};
const lookOf = (value) => {
  let look = value;
  if (typeof look === "string") { try { look = JSON.parse(look); } catch (_) { return null; } }
  return look && typeof look === "object" && !Array.isArray(look) && look.presets && typeof look.presets === "object" && Object.keys(look.presets).length ? look : null;
};
const valueOf = (look, cat) => String((CATS[cat].preset ? look.presets[cat] : look[cat]) || "").toLowerCase();
// The look a change is written into: the saved one, or for a character who has none yet the one they have on. Null when there is neither.
async function base(core, player, character) {
  let live = null;
  try { live = player.getLook(); } catch (_) {}
  return lookOf(await core.metadata.getCharacter(character, "look")) || lookOf(live);
}
// A clean { category: value } or a refusal. look: what they have; what would change nothing is left out, so it is never paid for.
function validate(patch, tabs, look) {
  const given = patch && typeof patch === "object" && !Array.isArray(patch) ? patch : {};
  const clean = {}, otherBody = look.gender === "female" ? /(Hair|HairColor|Marking|MakeupLip|MakeupEyeShadow|MakeupEyeLiner|MakeupBlush)Male/i : /Female/i;
  for (const [cat, value] of Object.entries(given)) {
    if (!tabs.includes(cat) || !CATS[cat]) throw new Refusal("noSuch");
    if (typeof value !== "string" || value.length > 64 || !CATS[cat].accept.test(value) || (!value && !BEARD.includes(cat)) || otherBody.test(value)) throw new Refusal("noSuch");
    if (/^(haircolor|makeup)/i.test(value) && !COLOURS[value.toLowerCase()]) throw new Refusal("noSuch");
    if (value.toLowerCase() !== valueOf(look, cat)) clean[cat] = value;
  }
  if (!Object.keys(clean).length) throw new Refusal("noChanges");
  if (clean.facialHairColor !== undefined && !(clean.facialHair !== undefined ? clean.facialHair : look.facialHair)) throw new Refusal("noBeard");
  return clean;
}
// The change written into a look. Nothing else of the look is touched: the name, the size and the rest stay as they were.
function merge(look, patch) {
  const next = { ...look, presets: { ...look.presets } };
  for (const [cat, value] of Object.entries(patch)) {
    if (CATS[cat].preset) next.presets[cat] = value;
    else next[cat] = value;
  }
  return next;
}
// The paid change, written down. The script that brings characters into the world reads this look back when they join and shows it to everyone.
async function save(core, player, character, patch) {
  const look = await base(core, player, character);
  if (!look) throw new Error("there is no look to write it into");
  await core.metadata.setCharacter(character, "look", merge(look, patch));
}
// Whether the saved look holds the change: asked after a crash, about a bank payment.
async function holds(core, character, patch) {
  const look = lookOf(await core.metadata.getCharacter(character, "look"));
  return Boolean(look) && Object.entries(patch).every(([cat, value]) => CATS[cat] && valueOf(look, cat) === value.toLowerCase());
}
module.exports = { CATS, DEFAULT_TABS, tabsOf, priceOf, base, validate, merge, save, holds };
