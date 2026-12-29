# fh-clothing

A clothing shop and a wardrobe for [ArcaneMP](https://docs.arcane.mp/) servers with [Foundations](https://github.com/arcane-mp/foundations).
Free and open source (MIT). Questions and bug reports: open an issue or write on [Discord](https://discord.gg/85mqp5gXMh).

![The shop](docs/shop.webp)

- **Shop**: click a piece and it is on your character. Turn, zoom, fill the basket, pay in cash or by bank.
- **Wardrobe**: get dressed, write a name and save the outfit; a click puts it on again. Its pieces may be in the bag, in the wardrobe or some in each: they are found, and what comes off is put away. If a piece is missing it says which. With fh-inventory, clothes are kept there, out of the bag.

![The wardrobe](docs/wardrobe.webp)

## Install

1. Put this folder in `resources`, named `fh-clothing`, and start the server.
2. In the game, as staff, stand where you want them: `/clothingshop add gladrags Gladrags Wizardwear` and `/wardrobe add dormitory`.

| Needs | |
| --- | --- |
| `hmp-lib`, `hmp-core` | Always |
| `hmp-interact` | For the prompt at the places. Without it only the commands open the windows |
| `hmp-banking` | To pay by bank. Without it the shop takes cash only |
| [`fh-inventory`](https://github.com/jstFrost/fh-inventory) 1.2 or newer | To really wear a piece while trying it on, and to keep clothes in the wardrobe. Without it, or with an older one, clothes are drawn on the character, and the wardrobe only saves outfits. **1.2 is not out yet: it is the next update of fh-inventory** |

## Commands

For the `admin` group, or the hmp-admin permission `command.clothing`.

| | |
| --- | --- |
| `/clothingshop add <name> [label]`, `/wardrobe add <name> [label]` | A place where you stand |
| `... remove <name>`, `... list` | |
| `... open` | Opens it wherever you are |
| `... reload` | Reads the settings again |

## Settings

`data/fh-clothing.json`, written the first time the server starts. After a change: `/clothingshop reload`.

| Setting | As it comes | |
| --- | --- | --- |
| `language` | `"en"` | `"en"`, `"it"`, `"fr"`, `"de"`, `"es"`, `"pt"` or `"el"`: everything the players read. One file each in `server/lang/`; to add one, copy it and list it in `server/lang.js` |
| `priceMultiplier` | `1` | On every price |
| `prices` | `{}` | The price of one piece: `{ "Outfit_008_Basic": 500 }` |
| `names` | `{}` | The clothes have the names the game gives them, in the language above (English for Greek, which the game does not have). A name of your own for one piece: `{ "Outfit_008_Basic": "Grey jumper" }` |
| `hide` | `["Outfit_001_*"]` | Never sold. `*` stands for anything |
| `maxBasket` | `20` | Pieces in one purchase |
| `maxOutfits` | `12` | Outfits for each character |
| `wardrobeSpace` | `100` | Clothes a character can keep |
| `wardrobeAnywhere` | `false` | `/wardrobe` opens it anywhere, for everyone |

## Why nothing can be duplicated

- A piece tried on is lent. It has a unique id, written down before the piece exists, and fh-inventory neither shows, saves, sells nor
  drops it. Nothing is sold or stored until every lent piece is back. After a crash it is taken away when the player joins.
- The server works out prices, money, room and distance itself. The page only says which pieces.
- In cash, coins and clothes change hands in one single change of the inventory: all of it happens, or nothing.
- By bank, the purchase is written in `data/fh-clothing-payments.json` first. If the clothes do not arrive the money is paid back once,
  even if the server stopped in between. Purchases it cannot be sure about are left alone and written in the server's console.
- Outfits are lists, not clothes: wearing one moves pieces the player owns and never makes any.

The pictures in `ui/icons` are textures of the game, and the names in `server/names` are the ones it gives to the clothes. They belong to its owners, are not covered by the licence, and are here only to show the clothes.
