"use strict";
// Paying. Cash and clothes change hands in one single change of the inventory: all of it happens, or nothing does. A bank payment is written
// down before it is made; whatever goes wrong after that is paid back once, under the same number, even if the server dies in between.
const { Refusal } = require("./lang.js");
const COIN = "Knuts"; // how the game calls Galleons
const GONE = 10000, SAVED = 2000; // ms: how long the buyer waits for the game, and until the inventory is surely saved

module.exports = function createTill({ holds = async () => false, rows, memo = () => "Clothing shop", owned = async (player) => rows(player), bank, journal, newVariation, newReference, characterId, log, wait = (ms) => new Promise((done) => setTimeout(done, ms)), gone = GONE, saved = SAVED }) {
  const cashOf = (player) => rows(player).filter((r) => r.itemId === COIN).reduce((t, r) => t + (Number(r.count) || 0), 0);
  const patch = (player, ops) => new Promise((done, failed) => player.inventory.patch(ops, {}, (error, result) => (error ? failed(Object.assign(new Error(error.message || error.code || "refused"), { code: error.code })) : done(result))));
  const giving = (items) => items.map(({ itemId, variation }) => ({ op: "give", itemId, count: 1, variation, identified: true }));
  // The buyer is not kept waiting for ever; the outcome is dealt with whenever it comes.
  const waited = (outcome) => Promise.race([outcome, wait(gone).then(() => { throw new Refusal("noAnswer"); })]);

  async function payBack(entry) {
    await bank().transactions.credit(entry.account, entry.total, { resource: "fh-clothing", reference: `${entry.reference}:refund`, memo: entry.note || memo() });
    journal.remove(entry.reference);
    log.info(`${entry.reference}: ${entry.total} Galleons paid back to character ${entry.character}`);
  }

  // The bank payment, written down before it is made. keep: what the journal needs to know after a crash.
  async function debit(player, total, note, keep, metadata) {
    const banking = bank();
    if (!banking) throw new Refusal("bankClosed");
    const account = await banking.accounts.personal(player), character = characterId(player);
    if (!account || !(Number(account.balance) >= total)) throw new Refusal("noBank");
    const entry = { reference: newReference(character), character, account: account.id, total, ...keep, at: new Date().toISOString(), ...(note ? { note } : {}) };
    journal.add(entry); // throws when it cannot be written: then nothing is paid
    try { await banking.transactions.debit(account.id, total, { resource: "fh-clothing", reference: entry.reference, actor: player, memo: note || memo(), metadata }); }
    catch (error) {
      let done = null;
      try { done = await banking.transactions.get(entry.reference); } catch (_) { journal.due(entry.reference); throw new Refusal("bankSilent"); }
      if (!done || done.status !== "completed") { journal.remove(entry.reference); throw new Refusal("bankRefused"); }
    }
    return entry;
  }

  // Something that is not a thing in the bag (the barber). apply() writes it down; when it fails the money goes back. change: what was bought.
  async function charge(player, total, how, note, change, apply) {
    if (how === "cash") {
      if (cashOf(player) < total) throw new Refusal("noCash");
      const outcome = (async () => {
        await patch(player, [{ op: "remove", itemId: COIN, count: total }]).catch((error) => { log.warn(`Cash payment by character ${characterId(player)} refused by the game: ${error.message}`); throw new Refusal("changeFailed"); });
        try { await apply(); } catch (error) {
          log.warn(`The change could not be written: ${error.message}`);
          await patch(player, [{ op: "give", itemId: COIN, count: total }]).catch((failed) => log.error(`${total} Galleons of character ${characterId(player)} could not be given back: ${failed.message}`));
          throw new Refusal("changeFailed");
        }
      })();
      outcome.catch(() => {});
      return waited(outcome);
    }
    const entry = await debit(player, total, note, { items: [], change }, { change });
    try { await apply(); journal.remove(entry.reference); } catch (error) {
      log.warn(`${entry.reference}: ${error.message}`);
      try { await payBack(entry); } catch (failed) { journal.due(entry.reference); log.error(`${entry.reference}: ${total} Galleons could not be paid back yet: ${failed.message}`); throw new Refusal("changeLater"); }
      throw new Refusal("changeReturned");
    }
  }

  // ids: checked by the caller, as is the room for them. Gives the new pieces, each with a name of its own. note: what the money is for, in the journal and at the bank.
  async function pay(player, ids, total, how, note) {
    const items = ids.map((itemId) => ({ itemId, variation: newVariation() }));
    if (how === "cash") {
      if (cashOf(player) < total) throw new Refusal("noCash");
      const outcome = patch(player, [{ op: "remove", itemId: COIN, count: total }, ...giving(items)]).catch((error) => { log.warn(`Cash purchase by character ${characterId(player)} refused by the game: ${error.message}`); throw new Refusal("cashRefused"); });
      outcome.catch(() => {});
      await waited(outcome);
      return items;
    }
    const entry = await debit(player, total, note, { items }, { items: ids });
    const { character } = entry;
    const outcome = (async () => {
      if (player.connected === false || characterId(player) !== character) throw new Error("The buyer is gone.");
      await patch(player, giving(items));
    })().then(() => { setTimeout(() => journal.remove(entry.reference), saved); }, async (error) => {
      try { await payBack(entry); } catch (failed) { journal.due(entry.reference); log.error(`${entry.reference}: ${total} Galleons could not be paid back yet: ${failed.message}`); throw new Refusal("bankLater"); }
      log.warn(`${entry.reference}: ${error.message}`);
      throw new Refusal("bankReturned");
    });
    outcome.catch(() => {});
    await waited(outcome);
    return items;
  }

  // After a crash: paid, and not one of the pieces is there. Only when their things are surely in place (ready), and never for what is going on now.
  async function recover(player, ready) {
    const character = characterId(player);
    for (const entry of journal.left(character)) {
      const paid = bank() && await bank().transactions.get(entry.reference);
      if (!bank()) return;
      if (!paid || paid.status === "failed" || paid.status === "compensated") { journal.remove(entry.reference); continue; }
      if (paid.status === "completed" && entry.change) { // written means delivered
        if (await holds(character, entry.change)) journal.remove(entry.reference); else await payBack(entry);
        continue;
      }
      if (paid.status !== "completed" || !ready) { log.warn(`${entry.reference}: a purchase of ${entry.total} Galleons by character ${character} was cut short; look at it by hand`); continue; }
      if (characterId(player) !== character) return;
      const all = await owned(player), got = entry.items.filter((one) => all.some((r) => r.itemId === one.itemId && r.variation === one.variation));
      if (got.length) { journal.remove(entry.reference); continue; }
      await payBack(entry);
    }
  }
  return { pay, charge, recover, cashOf };
};

// The payments under way, in one small file. left(): those of before the server started, and those that are due to be looked at.
module.exports.createJournal = function createJournal({ fs, path, file, log }) {
  let entries = [];
  try { entries = JSON.parse(fs.readFileSync(file, "utf8")); if (!Array.isArray(entries)) entries = []; } catch (error) { if (error.code !== "ENOENT") { log.error(`${file} cannot be read, it is kept aside: ${error.message}`); fs.renameSync(file, `${file}.bad-${Date.now()}`); } }
  const old = new Set(entries.map((one) => one.reference));
  const write = (next) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(`${file}.tmp`, `${JSON.stringify(next, null, 1)}\n`); fs.renameSync(`${file}.tmp`, file); entries = next; };
  return {
    add: (entry) => write([...entries, entry]),
    remove(reference) { try { write(entries.filter((one) => one.reference !== reference)); } catch (error) { log.error(`${reference}: ${error.message}`); } },
    due: (reference) => old.add(reference),
    left: (character) => entries.filter((one) => one.character === character && old.has(one.reference)),
  };
};
