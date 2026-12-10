import { describe, it, expect } from 'vitest';
import { buildExport, parseBackup } from '../src/app/components/backup.js';
import Backup from '../src/app/components/backup.js';
import Database from '../src/app/components/database.js';
import Questionnaire from '../src/app/components/questionnaire.js';
import config from '../src/index.json';

class MemoryStore {
  constructor() { this.data = {}; }
  async getItem(k) { return k in this.data ? this.data[k] : null; }
  async setItem(k, v) { this.data[k] = v; }
}

const sample = {
  type: 0,
  patient: { id: 'P1', birth: '1950-01-01', gender: '1', notes: null },
  answers: { 1: '2', '11-0': 'true' },
  _id: 'abcdefghijklmnop',
  createdAt: new Date('2020-01-01T10:00:00Z'),
  updatedAt: new Date('2020-01-01T10:00:00Z'),
};

const count = config.questionnaires.length;

describe('backup file', () => {
  it('round-trips through JSON', () => {
    const text = JSON.stringify(buildExport([sample], '2.0.0'));
    const { docs, rejected } = parseBackup(text, count);
    expect(rejected).toBe(0);
    expect(docs).toEqual([sample]);
  });

  it('rejects files that are not SGRQ backups', () => {
    expect(() => parseBackup('nope', count)).toThrow();
    expect(() => parseBackup('{"documents":[]}', count)).toThrow();
  });

  it('drops invalid entries and unknown fields', () => {
    const evil = { ...sample, _id: 'x"><img src=x>', };
    const extra = { ...sample, _id: 'qqqqqqqqqqqqqqqq', $where: 'x', patient: { ...sample.patient, isAdmin: true } };
    const badType = { ...sample, _id: 'rrrrrrrrrrrrrrrr', type: 99 };
    const text = JSON.stringify(buildExport([evil, extra, badType], '2.0.0'));
    const { docs, rejected } = parseBackup(text, count);
    expect(rejected).toBe(2);
    expect(docs).toHaveLength(1);
    expect(docs[0].$where).toBeUndefined();
    expect(docs[0].patient.isAdmin).toBeUndefined();
  });

  it('import adds only missing questionnaires', async () => {
    const db = new Database({ filename: 'f', store: new MemoryStore() });
    await db.init();
    await db.insert(sample);
    const backup = new Backup(db, new Questionnaire(config.questionnaires), config, '2.0.0');
    const other = { ...sample, _id: 'zzzzzzzzzzzzzzzz' };
    const result = await backup.importText(JSON.stringify(buildExport([sample, other], '2.0.0')));
    expect(result).toEqual({ added: 1, skipped: 1, rejected: 0 });
    expect(db.all()).toHaveLength(2);
  });
});
