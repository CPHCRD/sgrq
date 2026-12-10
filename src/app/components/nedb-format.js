// Reads and writes the on-disk format of NeDB 1.8, which versions 1.x of this app
// used to persist data in the browser (IndexedDB via localforage).
//
// The format is an append-only log: one JSON document per line.
// - Dates are stored as {"$$date": <milliseconds>}.
// - A later line with the same _id replaces the earlier one.
// - {"$$deleted": true, "_id": "..."} removes a document.
// - Lines with $$indexCreated / $$indexRemoved describe indexes and are not documents.
//
// Keeping this exact format means data written by the new version can still be read
// by the old one (and vice versa), so a rollback never loses anything.

export function serialize(doc) {
  return JSON.stringify(doc, function (key, value) {
    if (value === undefined || value === null) {
      return value;
    }
    const original = this[key];
    if (original instanceof Date || (original && typeof original.getTime === 'function')) {
      return { $$date: original.getTime() };
    }
    return value;
  });
}

export function deserialize(line) {
  return JSON.parse(line, (key, value) => {
    if (key === '$$date') {
      return new Date(value);
    }
    if (value && typeof value === 'object' && value.$$date instanceof Date) {
      return value.$$date;
    }
    return value;
  });
}

/**
 * Turns the raw log into the current set of documents.
 * Corrupt lines are skipped and counted, never thrown away from storage.
 */
export function parseLog(raw) {
  const byId = new Map();
  let corrupt = 0;
  const lines = (raw || '').split('\n');
  for (const line of lines) {
    if (line.trim() === '') {
      continue;
    }
    let doc;
    try {
      doc = deserialize(line);
    } catch (e) {
      corrupt += 1;
      continue;
    }
    if (!doc || typeof doc !== 'object') {
      corrupt += 1;
      continue;
    }
    if (doc._id) {
      if (doc.$$deleted === true) {
        byId.delete(doc._id);
      } else {
        byId.set(doc._id, doc);
      }
    }
    // $$indexCreated / $$indexRemoved lines are ignored: this app has no custom indexes.
  }
  return { docs: Array.from(byId.values()), corrupt };
}

export function deletionLine(id) {
  return serialize({ $$deleted: true, _id: id });
}

const ID_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

// 16-character alphanumeric id, like NeDB's own.
export function createId(length = 16) {
  const bytes = new Uint8Array(length);
  globalThis.crypto.getRandomValues(bytes);
  let id = '';
  for (const byte of bytes) {
    id += ID_ALPHABET[byte % ID_ALPHABET.length];
  }
  return id;
}
