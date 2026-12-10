// Export and import of all stored questionnaires as a JSON file, so users can keep
// a copy outside the browser and move their data to another browser or computer.

const FORMAT = 'sgrq-backup';
const FORMAT_VERSION = 1;
const DATE_FIELDS = ['createdAt', 'updatedAt'];

export function buildExport(docs, appVersion) {
  return {
    format: FORMAT,
    formatVersion: FORMAT_VERSION,
    appVersion,
    exportedAt: new Date().toISOString(),
    documents: docs,
  };
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function toNullableString(value) {
  return value === null || value === undefined ? null : String(value);
}

// Keeps only the fields the application uses, with the expected types.
export function sanitiseDocument(raw, questionnaireCount) {
  if (!isPlainObject(raw)) return null;
  if (typeof raw._id !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(raw._id)) return null;
  if (!Number.isInteger(raw.type) || raw.type < 0 || raw.type >= questionnaireCount) return null;
  if (!isPlainObject(raw.answers) || !isPlainObject(raw.patient)) return null;

  const answers = {};
  for (const [key, value] of Object.entries(raw.answers)) {
    if (!/^\d+(-\d+)?$/.test(key)) return null;
    answers[key] = toNullableString(value);
  }

  const patient = {
    id: toNullableString(raw.patient.id),
    birth: toNullableString(raw.patient.birth),
    gender: toNullableString(raw.patient.gender),
    notes: toNullableString(raw.patient.notes),
  };

  const doc = { type: raw.type, patient, answers, _id: raw._id };
  for (const field of DATE_FIELDS) {
    const date = new Date(raw[field]);
    if (raw[field] === undefined || Number.isNaN(date.getTime())) return null;
    doc[field] = date;
  }
  return doc;
}

/**
 * Parses a backup file. Returns the valid documents and how many entries were rejected.
 * Throws if the file is not an SGRQ backup at all.
 */
export function parseBackup(text, questionnaireCount) {
  let data;
  try {
    data = JSON.parse(text);
  } catch (e) {
    throw new Error('The file is not valid JSON.');
  }
  if (!isPlainObject(data) || data.format !== FORMAT || !Array.isArray(data.documents)) {
    throw new Error('The file is not an SGRQ backup.');
  }
  if (data.formatVersion > FORMAT_VERSION) {
    throw new Error('The backup was made by a newer version of SGRQ.');
  }
  const docs = [];
  let rejected = 0;
  for (const raw of data.documents) {
    const doc = sanitiseDocument(raw, questionnaireCount);
    if (doc) docs.push(doc);
    else rejected += 1;
  }
  return { docs, rejected };
}

export default class Backup {
  constructor(database, questionnaire, config, appVersion) {
    this.database = database;
    this.questionnaire = questionnaire;
    this.config = config;
    this.appVersion = appVersion;
  }

  download() {
    const docs = this.database.all();
    const json = JSON.stringify(buildExport(docs, this.appVersion), null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const stamp = new Date().toISOString().slice(0, 10);
    link.href = url;
    link.download = `sgrq-backup-${stamp}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return docs.length;
  }

  // Adds the questionnaires from the file that are not already stored. Never
  // overwrites or deletes existing data.
  async importText(text) {
    const { docs, rejected } = parseBackup(text, this.config.questionnaires.length);
    const fresh = docs.filter(doc => !this.database.has(doc._id));
    if (fresh.length > 0) {
      await this.database.insertMany(fresh);
      fresh.forEach(doc => this.questionnaire.add(structuredClone(doc)));
    }
    return { added: fresh.length, skipped: docs.length - fresh.length, rejected };
  }
}
