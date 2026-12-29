"use strict";
// The game's own colours for the barber: the preset id in lower case and the colour it is. The same numbers fh-creator uses,
// written from the game's own files. The page paints the swatches with them; the game says which ones a body can wear.
var LOOKS = {
  colours: {
    "haircolorfemale001": "#42424f", "haircolorfemale002": "#939393", "haircolorfemale003": "#8f8b85", "haircolorfemale004": "#f8fffd",
    "haircolorfemale006": "#633b0c", "haircolorfemale007": "#8e6a4e", "haircolorfemale008": "#896333", "haircolorfemale009": "#988964",
    "haircolorfemale010": "#c1a596", "haircolorfemale011": "#b1a58b", "haircolorfemale012": "#e9d590", "haircolorfemale013": "#ffe6ce",
    "haircolorfemale014": "#d24900", "haircolorfemale015": "#ea6432", "haircolorfemale016": "#ea6432", "haircolorfemale017": "#d48349",
    "haircolorfemale018": "#77b5e1", "haircolorfemale019": "#b0b0f0", "haircolorfemale020": "#8fb7e5", "haircolorfemale021": "#66d6ba",
    "haircolorfemale022": "#6cd8c6", "haircolorfemale023": "#95e829", "haircolorfemale024": "#9e619e", "haircolorfemale025": "#be7dce",
    "haircolorfemale026": "#ce8272", "haircolorfemale027": "#ce93cc", "haircolorfemale028": "#dc948b", "haircolorfemale029": "#ff94ac",
    "haircolorfemale030": "#f06975", "haircolorfemale031": "#766961", "haircolorfemale032": "#75533a", "haircolorfemale033": "#8c6951",
    "haircolormale001": "#42424f", "haircolormale002": "#939393", "haircolormale003": "#8f8b85", "haircolormale004": "#f8fffd",
    "haircolormale006": "#633b0c", "haircolormale007": "#8e6a4e", "haircolormale008": "#896333", "haircolormale009": "#988964",
    "haircolormale010": "#c1a596", "haircolormale011": "#b1a58b", "haircolormale012": "#e9d590", "haircolormale013": "#ffe6ce",
    "haircolormale014": "#d24900", "haircolormale015": "#ea6432", "haircolormale016": "#ea6432", "haircolormale017": "#d48349",
    "haircolormale018": "#77b5e1", "haircolormale019": "#b0b0f0", "haircolormale020": "#8fb7e5", "haircolormale021": "#66d6ba",
    "haircolormale022": "#6cd8c6", "haircolormale023": "#95e829", "haircolormale024": "#9e619e", "haircolormale025": "#be7dce",
    "haircolormale026": "#ce8272", "haircolormale027": "#ce93cc", "haircolormale028": "#dc948b", "haircolormale029": "#ff94ac",
    "haircolormale030": "#f06975", "haircolormale031": "#766961", "haircolormale032": "#75533a", "haircolormale033": "#8c6951",
    "makeupblushfemalecolor001": "#ffffff", "makeupblushfemalecolor002": "#deafae", "makeupblushfemalecolor003": "#b17271", "makeupblushfemalecolor004": "#b782a7",
    "makeupblushfemalecolor005": "#8e5044", "makeupblushfemalecolor006": "#ab7a5a", "makeupblushfemalecolor007": "#d0a28b", "makeupblushfemalecolor008": "#bb724b",
    "makeupblushfemalecolor009": "#e9687a", "makeupblushfemalecolor010": "#d5569b", "makeupblushmalecolor001": "#ffffff", "makeupblushmalecolor002": "#deafae",
    "makeupblushmalecolor003": "#b17271", "makeupblushmalecolor004": "#b782a7", "makeupblushmalecolor005": "#8e5044", "makeupblushmalecolor006": "#ab7a5a",
    "makeupblushmalecolor007": "#d0a28b", "makeupblushmalecolor008": "#bb724b", "makeupblushmalecolor009": "#e9687a", "makeupblushmalecolor010": "#d5569b",
    "makeupeyelinerfemalecolor001": "#ffffff", "makeupeyelinerfemalecolor002": "#363636", "makeupeyelinerfemalecolor003": "#6e3257", "makeupeyelinerfemalecolor004": "#796b62",
    "makeupeyelinerfemalecolor005": "#7b5e16", "makeupeyelinerfemalecolor006": "#ffffff", "makeupeyelinerfemalecolor007": "#842a2a", "makeupeyelinerfemalecolor008": "#2f904e",
    "makeupeyelinerfemalecolor009": "#2b6497", "makeupeyelinerfemalecolor010": "#7e744a", "makeupeyelinermalecolor001": "#ffffff", "makeupeyelinermalecolor002": "#353535",
    "makeupeyelinermalecolor003": "#6d3256", "makeupeyelinermalecolor004": "#796b62", "makeupeyelinermalecolor005": "#7b5d15", "makeupeyelinermalecolor006": "#ffffff",
    "makeupeyelinermalecolor007": "#842a2a", "makeupeyelinermalecolor008": "#2f904e", "makeupeyelinermalecolor009": "#2b6497", "makeupeyelinermalecolor010": "#7e744a",
    "makeupeyeshadowfemalecolor001": "#000000", "makeupeyeshadowfemalecolor002": "#6d5746", "makeupeyeshadowfemalecolor003": "#8e6e5f", "makeupeyeshadowfemalecolor004": "#8ba2cc",
    "makeupeyeshadowfemalecolor005": "#e0d3cf", "makeupeyeshadowfemalecolor006": "#383433", "makeupeyeshadowfemalecolor007": "#8c4c4c", "makeupeyeshadowfemalecolor008": "#528069",
    "makeupeyeshadowfemalecolor009": "#999a6e", "makeupeyeshadowfemalecolor010": "#999a6d", "makeupeyeshadowmalecolor001": "#000000", "makeupeyeshadowmalecolor002": "#6d5746",
    "makeupeyeshadowmalecolor003": "#8e6e5f", "makeupeyeshadowmalecolor004": "#8ba2cc", "makeupeyeshadowmalecolor005": "#e1d3cf", "makeupeyeshadowmalecolor006": "#383433",
    "makeupeyeshadowmalecolor007": "#8c4b4c", "makeupeyeshadowmalecolor008": "#528069", "makeupeyeshadowmalecolor009": "#4d5c8f", "makeupeyeshadowmalecolor010": "#999a6d",
    "makeuplipfemalecolor001": "#000000", "makeuplipfemalecolor002": "#751512", "makeuplipfemalecolor003": "#612528", "makeuplipfemalecolor004": "#cd99b7",
    "makeuplipfemalecolor005": "#772c5f", "makeuplipfemalecolor006": "#000000", "makeuplipfemalecolor007": "#97221d", "makeuplipfemalecolor008": "#2f904f",
    "makeuplipfemalecolor009": "#3171ab", "makeuplipfemalecolor010": "#bc974a", "makeuplipmalecolor001": "#000000", "makeuplipmalecolor002": "#751512",
    "makeuplipmalecolor003": "#a74549", "makeuplipmalecolor004": "#ce99b7", "makeuplipmalecolor005": "#772a5f", "makeuplipmalecolor006": "#000000",
    "makeuplipmalecolor007": "#97221d", "makeuplipmalecolor008": "#2f904e", "makeuplipmalecolor009": "#3271ab", "makeuplipmalecolor010": "#bc974a"
  },
  // The game draws its hair once for both bodies, and a number means a different style on each. A witch's number is the
  // wizard's turned into its twin, so the same picture shows for both.
  hair: function (id) {
    var m = /^Hair(Male|Female)(\d{3})$/i.exec(id || "");
    if (!m) return null;
    var n = Number(m[2]);
    if (m[1].toLowerCase() === "female") n = n <= 15 ? n + 15 : n <= 30 ? n - 15 : n;
    var file = "HairMale" + String(n).padStart(3, "0");
    return LOOKS.pictures[file] ? file : null;
  },
  pictures: {
    "HairMale001": true, "HairMale002": true, "HairMale003": true, "HairMale004": true, "HairMale005": true, "HairMale006": true,
    "HairMale007": true, "HairMale008": true, "HairMale009": true, "HairMale010": true, "HairMale011": true, "HairMale012": true,
    "HairMale013": true, "HairMale014": true, "HairMale015": true, "HairMale016": true, "HairMale017": true, "HairMale018": true,
    "HairMale019": true, "HairMale020": true, "HairMale021": true, "HairMale022": true, "HairMale023": true, "HairMale024": true,
    "HairMale025": true, "HairMale026": true, "HairMale027": true, "HairMale028": true, "HairMale029": true, "HairMale030": true,
    "HairMale031": true, "HairMale032": true, "HairMale033": true, "HairMale034": true, "HairMale035": true, "HairMale036": true,
    "HairMale037": true, "HairMale038": true, "HairMale039": true, "HairMale040": true, "HairMale041": true, "HairMale042": true,
    "HairMale043": true, "HairMale044": true, "HairMale045": true, "HairMale046": true, "HairMale047": true, "HairMale048": true,
    "HairMale049": true, "HairMale050": true, "HairMale051": true, "HairMale052": true
  },
};

if (typeof module !== "undefined") module.exports = LOOKS; // the server checks colour ids against them
