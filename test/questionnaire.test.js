import { describe, it, expect } from 'vitest';
import Questionnaire from '../src/app/components/questionnaire.js';
import config from '../src/index.json';
import fixtures from './fixtures-docs.json';

const docs = () => structuredClone(fixtures);

describe('Questionnaire scoring', () => {
  it('stores and removes questionnaires by id', () => {
    const q = new Questionnaire(config.questionnaires);
    const doc = docs()[0];
    q.add(doc);
    expect(q.all[doc._id]).toBe(doc);
    q.remove(doc._id);
    expect(q.all[doc._id]).toBeUndefined();
  });

  it('calculates consistent totals', () => {
    const q = new Questionnaire(config.questionnaires);
    const score = q.calculateScore(docs()[0]);
    let total = 0, totalWeight = 0, answeredWeight = 0;
    for (const c of Object.values(score.categories)) {
      expect(c.unanswered + c.answered).toBe(c.total);
      expect(c.answeredWeight).toBeLessThanOrEqual(c.totalWeight);
      total += c.total;
      totalWeight += c.totalWeight;
      answeredWeight += c.answeredWeight;
    }
    expect(score.total).toBe(total);
    expect(score.totalWeight).toBe(totalWeight);
    expect(score.answeredWeight).toBe(answeredWeight);
    expect(score.score).toBe((100 * answeredWeight) / totalWeight);
    expect(score.valid).toBe(true);
  });

  it('marks questionnaires with too many unanswered questions as invalid', () => {
    const q = new Questionnaire(config.questionnaires);
    const doc = docs()[2];
    const score = q.calculateScore(doc);
    for (const [key, c] of Object.entries(score.categories)) {
      expect(c.valid).toBe(false);
      expect(c.unanswered > config.questionnaires[doc.type].categories[key].maxAnswersMissing).toBe(true);
    }
    expect(score.valid).toBe(false);
  });

  it('keeps the scores of version 1.x (regression)', () => {
    const q = new Questionnaire(config.questionnaires);
    const scores = docs().map(d => {
      const s = q.calculateScore(d);
      return { score: s.score, valid: s.valid, categories: Object.fromEntries(Object.entries(s.categories).map(([k, c]) => [k, c.valid ? c.score : null])) };
    });
    expect(scores).toMatchSnapshot();
  });
});
