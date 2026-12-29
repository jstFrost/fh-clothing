"use strict";
// Everything the players read, by language. [one, many]: the words for one and for more; {n} and the like are filled in.
const LANGS = { en: require("./lang/en.js"), it: require("./lang/it.js"), fr: require("./lang/fr.js"), de: require("./lang/de.js"), es: require("./lang/es.js"), pt: require("./lang/pt.js"), el: require("./lang/el.js") };
const LANGUAGES = Object.keys(LANGS);
// An unknown or missing language, or a line it does not have, is English.
const pageOf = (language) => ({ ...LANGS.en.page, ...(LANGS[language] || LANGS.en).page, locale: LANGS[language] ? language : "en" });
function text(language, key, values = {}) {
  const line = (LANGS[language] || LANGS.en).server[key] || LANGS.en.server[key];
  return (Array.isArray(line) ? line[values.n === 1 ? 0 : 1] : line).replace(/\{(\w+)\}/g, (all, name) => (name in values ? String(values[name]) : all));
}
// What the clothes are called: the game's own names, which it has in every language but Greek. The names of the settings win.
const NAMES = { en: require("./names/en.js"), it: require("./names/it.js"), fr: require("./names/fr.js"), de: require("./names/de.js"), es: require("./names/es.js"), pt: require("./names/pt.js") };
const namesOf = (language, own) => ({ ...(NAMES[language] || NAMES.en), ...own });
// Something the player is told: `key` is the line, the message is its English for the console.
class Refusal extends Error { constructor(key, values) { super(text("en", key, values)); this.key = key; this.values = values; } }
module.exports = { LANGS, LANGUAGES, pageOf, namesOf, text, Refusal };
