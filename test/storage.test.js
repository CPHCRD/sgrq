import { describe, it, expect, beforeEach } from 'vitest';
import { serialize, deserialize, parseLog, deletionLine, createId } from '../src/app/components/nedb-format.js';
import Database from '../src/app/components/database.js';

const FILENAME = './SGRQ-database-v1.db';

// In-memory stand-in for a localforage instance.
class MemoryStore {
  constructor(initial = {}) {
    this.data = { ...initial };
  }
  async getItem(key) {
    return key in this.data ? this.data[key] : null;
  }
  async setItem(key, value) {
    this.data[key] = value;
    return value;
  }
}

// A log exactly as NeDB 1.8 (app v1.x) writes it.
const legacyLog = [
  '{"type":0,"patient":{"id":"P1","birth":"1950-02-03","gender":"0","notes":null},"answers":{"1":"2"},"_id":"aaaaaaaaaaaaaaa1","createdAt":{"$$date":1461491509884},"updatedAt":{"$$date":1461491509884}}',
  '{"type":1,"patient":{"id":"P2","birth":null,"gender":"1","notes":"x"},"answers":{"1":"3"},"_id":"bbbbbbbbbbbbbbb2","createdAt":{"$$date":1461695500911},"updatedAt":{"$$date":1461695500911}}',
  '{"$$deleted":true,"_id":"bbbbbbbbbbbbbbb2"}',
  '{"type":0,"patient":{"id":"P3","birth":null,"gender":null,"notes":null},"answers":{"1":null},"_id":"ccccccccccccccc3","createdAt":{"$$date":1461695147474},"updatedAt":{"$$date":1461695147474}}',
  '{"$$indexCreated":{"fieldName":"type","unique":false,"sparse":false}}',
  '',
].join('\n');

describe('NeDB format', () => {
  it('serialises dates as $$date like NeDB', () => {
    const line = serialize({ _id: 'x', createdAt: new Date(1461491509884), n: null });
    expect(line).toBe('{"_id":"x","createdAt":{"$$date":1461491509884},"n":null}');
  });

  it('round-trips documents with dates', () => {
    const doc = { _id: 'x', createdAt: new Date(5), patient: { id: 'a' } };
    expect(deserialize(serialize(doc))).toEqual(doc);
  });

  it('replays a legacy log: deletions, indexes and dates', () => {
    const { docs, corrupt } = parseLog(legacyLog);
    expect(corrupt).toBe(0);
    expect(docs.map(d => d._id)).toEqual(['aaaaaaaaaaaaaaa1', 'ccccccccccccccc3']);
    expect(docs[0].createdAt).toBeInstanceOf(Date);
    expect(docs[0].createdAt.getTime()).toBe(1461491509884);
    expect(docs[0].patient.birth).toBe('1950-02-03');
  });

  it('later lines replace earlier ones with the same id', () => {
    const log = serialize({ _id: 'a', v: 1 }) + '\n' + serialize({ _id: 'a', v: 2 }) + '\n';
    expect(parseLog(log).docs).toEqual([{ _id: 'a', v: 2 }]);
  });

  it('skips corrupt lines without failing', () => {
    const { docs, corrupt } = parseLog(legacyLog + '{"broken\n');
    expect(docs).toHaveLength(2);
    expect(corrupt).toBe(1);
  });

  it('writes deletions like NeDB', () => {
    expect(deletionLine('abc')).toBe('{"$$deleted":true,"_id":"abc"}');
  });

  it('creates 16-character alphanumeric ids', () => {
    expect(createId()).toMatch(/^[A-Za-z0-9]{16}$/);
  });
});

describe('Database', () => {
  let store;
  let db;

  beforeEach(async () => {
    store = new MemoryStore({ [FILENAME]: legacyLog });
    db = new Database({ filename: FILENAME, timestampData: true, store });
  });

  it('loads legacy data without rewriting it', async () => {
    const docs = await db.init();
    expect(docs).toHaveLength(2);
    expect(store.data[FILENAME]).toBe(legacyLog);
  });

  it('keeps a one-off backup copy of the legacy data', async () => {
    await db.init();
    expect(store.data[FILENAME + '.backup-before-v2']).toBe(legacyLog);
    await db.insert({ type: 0, patient: {}, answers: {} });
    await new Database({ filename: FILENAME, store }).init();
    expect(store.data[FILENAME + '.backup-before-v2']).toBe(legacyLog);
  });

  it('does nothing to an empty store', async () => {
    store = new MemoryStore();
    db = new Database({ filename: FILENAME, store });
    expect(await db.init()).toEqual([]);
    expect(store.data).toEqual({});
  });

  it('appends inserts in NeDB format, readable after reload', async () => {
    await db.init();
    const doc = await db.insert({ type: 1, patient: { id: 'new' }, answers: { 1: '0' } });
    expect(doc._id).toMatch(/^[A-Za-z0-9]{16}$/);
    expect(doc.createdAt).toBeInstanceOf(Date);
    expect(store.data[FILENAME].startsWith(legacyLog)).toBe(true);
    expect(store.data[FILENAME].endsWith('\n')).toBe(true);

    const reloaded = await new Database({ filename: FILENAME, store }).init();
    expect(reloaded.map(d => d._id)).toContain(doc._id);
    expect(reloaded.find(d => d._id === doc._id).createdAt.getTime()).toBe(doc.createdAt.getTime());
  });

  it('appends deletions, honoured after reload', async () => {
    await db.init();
    expect(await db.remove('aaaaaaaaaaaaaaa1')).toBe(1);
    const reloaded = await new Database({ filename: FILENAME, store }).init();
    expect(reloaded.map(d => d._id)).toEqual(['ccccccccccccccc3']);
  });

  it('serialises concurrent writes', async () => {
    await db.init();
    await Promise.all([1, 2, 3, 4, 5].map(n => db.insert({ type: 0, patient: { id: String(n) }, answers: {} })));
    const reloaded = await new Database({ filename: FILENAME, store }).init();
    expect(reloaded).toHaveLength(7);
  });

  it('returns copies, so callers cannot alter stored documents', async () => {
    await db.init();
    const doc = await db.findOne('aaaaaaaaaaaaaaa1');
    doc.patient.id = 'changed';
    expect((await db.findOne('aaaaaaaaaaaaaaa1')).patient.id).toBe('P1');
  });
});
