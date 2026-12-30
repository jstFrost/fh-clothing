# fh-clothing

A clothing shop, a wardrobe and a barber for [ArcaneMP](https://docs.arcane.mp/) servers with [Foundations](https://github.com/arcane-mp/foundations).
Free and open source (MIT). Questions and bug reports: open an issue or write on [Discord](https://discord.gg/85mqp5gXMh).

![The shop](docs/shop.webp)

- **Shop**: click a piece and it is on your character. Turn, zoom, fill the basket, pay in cash or by bank.
- **Wardrobe**: get dressed, write a name and save the outfit; a click puts it on again. Its pieces may be in the bag, in the wardrobe or some in each: they are found, and what comes off is put away. If a piece is missing it says which. With fh-inventory, clothes are kept there, out of the bag.
- **Barber**: hairstyles, hair colour, beard and makeup, tried on the body for free; each change picked has its price and all of them are paid together. Taking the beard (or its colour) off is free. What is paid for is written into the character and stays, and other players see it. Beard colours need a beard, makeup colours a makeup style.
- **Somebody at the counter**: a shopkeeper stands at each shop and a barber at each barber, one of the game's own characters of your choice.
- **A camera that stays in the room**: with a wall in front or beside, the character turns to where there is space, or the camera comes closer.

![The wardrobe](docs/wardrobe.webp)

## Install

1. Put this folder in `resources`, named `fh-clothing`, and start the server.
2. In the game, as staff, stand where you want them: `/clothingshop add gladrags Gladrags Wizardwear`, `/wardrobe add dormitory` and `/barber add snelling`. The shopkeeper and the barber stand where you stood, facing the way you faced.

| Needs | |
| --- | --- |
| `hmp-lib`, `hmp-core` | Always |
| `hmp-interact` | For the prompt at the places. Without it only the commands open the windows |
| `hmp-banking` | To pay by bank. Without it the shop takes cash only |
| [`fh-inventory`](https://github.com/jstFrost/fh-inventory) 1.2 or newer | To really wear a piece while trying it on, and to keep clothes in the wardrobe. Without it, or with an older one, clothes are drawn on the character, and the wardrobe only saves outfits. |

## Commands

For staff, which is any of these:

- the `admin` group: nothing to set
- in `afk-adminmenu`, a role with the permission `world`: its `admin` and `owner` have it
- in `hmp-admin`, a group with the permission `command.clothing`. In `data/hmp-admin.json`, add to the list `roleRules`, with the name of your group, and restart the server: `{ "group": "moderator", "minimumGrade": 1, "capabilities": ["command.clothing"] }`

Opening `/admin` with the bootstrap secret does not put you in the `admin` group.

| | |
| --- | --- |
| `/clothingshop add <name> [label]`, `/wardrobe add <name> [label]`, `/barber add <name> [label]` | A place where you stand |
| `/clothingshop npc <name> [character]`, `/barber npc <name> [character]` | Brings the place, and who stands there, to where you stand, facing the way you face. Also puts somebody at a place made before version 2.5 |
| `/clothingshop npc <name> off`, `/barber npc <name> off` | Nobody stands there; the place stays |
| `... remove <name>`, `... list` | |
| `... open` | Opens it wherever you are |
| `... reload` | Reads the settings again |

## Settings

`data/fh-clothing.json`, written the first time the server starts. After a change: `/clothingshop reload`.

| Setting | As it comes | |
| --- | --- | --- |
| `language` | `"en"` | `"en"`, `"it"`, `"fr"`, `"de"`, `"es"`, `"pt"` or `"el"`: everything the players read. One file each in `server/lang/`; to add one, copy it and list it in `server/lang.js` |
| `shopNpc`, `barberNpc` | `"AugustusHill"`, `"CalliopeSnelling"` | Who stands at a shop or a barber added from then on. `false`: nobody. The names are in the [README of hmp-interact](https://github.com/arcane-mp/foundations/tree/main/resources/hmp-interact#optional-characters). At one place: `npc` and `yaw` in its entry |
| `priceMultiplier` | `1` | On every price |
| `prices` | `{}` | The price of one piece: `{ "Outfit_008_Basic": 500 }` |
| `names` | `{}` | The clothes have the names the game gives them, in the language above (English for Greek, which the game does not have). A name of your own for one piece: `{ "Outfit_008_Basic": "Grey jumper" }` |
| `hide` | `["Outfit_001_*"]` | Never sold. `*` stands for anything |
| `maxBasket` | `20` | Pieces in one purchase |
| `maxOutfits` | `12` | Outfits for each character |
| `wardrobeSpace` | `100` | Clothes a character can keep |
| `wardrobeAnywhere` | `false` | `/wardrobe` opens it anywhere, for everyone |
| `barber` | `true` | `false`: no barber at all |
| `barberPrice` | `25` | One barber change, in Galleons |
| `barberPrices` | `{}` | A price of its own for one change: `{ "hairColour": 12 }`. The changes are `hairStyle`, `hairColour`, `facialHair`, `facialHairColor`, `marking3`, `makeupLip`, `makeupEyeshadow`, `makeupEyeliner`, `makeupBlush` |
| `barberTabs` | `null` | Which changes the barber offers, in order: `["hairStyle", "hairColour"]`. All of them when left `null` |
| `barberAnywhere` | `false` | `/barber` opens it anywhere, for everyone |

## Why nothing can be duplicated

- A piece tried on is lent. It has a unique id, written down before the piece exists, and fh-inventory neither shows, saves, sells nor
  drops it. Nothing is sold or stored until every lent piece is back. After a crash it is taken away when the player joins.
- The server works out prices, money, room and distance itself. The page only says which pieces.
- In cash, coins and clothes change hands in one single change of the inventory: all of it happens, or nothing.
- By bank, the purchase is written in `data/fh-clothing-payments.json` first. If the clothes do not arrive the money is paid back once,
  even if the server stopped in between. Purchases it cannot be sure about are left alone and written in the server's console.
- Outfits are lists, not clothes: wearing one moves pieces the player owns and never makes any.
- At the barber the server checks every value and works out the price. If the change cannot be written into the character the money goes back; by bank it is written in the payments file first, as above. A change that is not paid for is only tried on: closing the window puts it back the way it was.

The icons of the barber are from [Game-icons](https://game-icons.net) by Lorc, Delapouite and contributors, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/), see `ui/LICENSE-game-icons.txt`.

The pictures in `ui/icons` and the hair pictures in `ui/looks` are textures of the game, and the names in `server/names` are the ones it gives to the clothes. They belong to its owners, are not covered by the licence, and are here only to show the clothes.
