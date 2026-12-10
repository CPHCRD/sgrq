import localforage from 'localforage';
import { serialize, parseLog, deletionLine, createId } from './nedb-format.js';

// Same storage location as the NeDB browser build used by versions 1.x:
// IndexedDB database "NeDB", object store "nedbdata" (localforage falls back to
// WebSQL or localStorage with the "NeDB/nedbdata/" prefix on very old browsers).
const STORE_CONFIG = { name: 'NeDB', storeName: 'nedbdata' };
const BACKUP_SUFFIX = '.backup-before-v2';

function clone(doc) {
  // structuredClone keeps Date objects intact.
  return structuredClone(doc);
}

export default class Database {
  constructor(options = {}) {
    this.filename = options.filename;
    this.timestampData = Boolean(options.timestampData);
    this.store = options.store || localforage.createInstance(STORE_CONFIG);
    this.docs = new Map();
    this.corruptLines = 0;
    // Every write is a read-modify-write of the whole log, so writes are queued.
    this.queue = Promise.resolve();
  }

  enqueue(task) {
    const run = this.queue.then(task);
    this.queue = run.catch(() => {});
    return run;
  }

  async append(lines) {
    const current = (await this.store.getItem(this.filename)) || '';
    await this.store.setItem(this.filename, current + lines.map(l => l + '\n').join(''));
  }

  async init() {
    const raw = (await this.store.getItem(this.filename)) || '';
    if (raw) {
      // One-off safety copy of the data as the old version left it. The old version
      // only ever reads this.filename, so this extra key does not affect it.
      const backupKey = this.filename + BACKUP_SUFFIX;
      if ((await this.store.getItem(backupKey)) === null) {
        await this.store.setItem(backupKey, raw);
      }
    }
    const { docs, corrupt } = parseLog(raw);
    this.corruptLines = corrupt;
    if (corrupt > 0) {
      console.warn(`SGRQ: skipped ${corrupt} unreadable line(s) in stored data.`);
    }
    this.docs = new Map(docs.map(doc => [doc._id, doc]));
    return this.all();
  }

  all() {
    return Array.from(this.docs.values()).map(clone);
  }

  has(docId) {
    return this.docs.has(docId);
  }

  insert(newDoc) {
    return this.enqueue(async () => {
      const doc = clone(newDoc);
      if (!doc._id) {
        do {
          doc._id = createId();
        } while (this.docs.has(doc._id));
      } else if (this.docs.has(doc._id)) {
        throw new Error(`Document ${doc._id} already exists`);
      }
      if (this.timestampData) {
        const now = new Date();
        if (doc.createdAt === undefined) doc.createdAt = now;
        if (doc.updatedAt === undefined) doc.updatedAt = now;
      }
      await this.append([serialize(doc)]);
      this.docs.set(doc._id, doc);
      return clone(doc);
    });
  }

  insertMany(newDocs) {
    return this.enqueue(async () => {
      const prepared = newDocs.map(clone);
      await this.append(prepared.map(serialize));
      prepared.forEach(doc => this.docs.set(doc._id, doc));
      return prepared.length;
    });
  }

  update(docId, newDoc) {
    return this.enqueue(async () => {
      const existing = this.docs.get(docId);
      if (!existing) {
        return 0;
      }
      const doc = clone(newDoc);
      doc._id = docId;
      if (this.timestampData) {
        doc.createdAt = existing.createdAt;
        doc.updatedAt = new Date();
      }
      await this.append([serialize(doc)]);
      this.docs.set(docId, doc);
      return 1;
    });
  }

  remove(docId) {
    return this.enqueue(async () => {
      if (!this.docs.has(docId)) {
        return 0;
      }
      await this.append([deletionLine(docId)]);
      this.docs.delete(docId);
      return 1;
    });
  }

  findOne(docId) {
    const doc = this.docs.get(docId);
    return Promise.resolve(doc ? clone(doc) : null);
  }

  find() {
    return Promise.resolve(this.all());
  }
}
