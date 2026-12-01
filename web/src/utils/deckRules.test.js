import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RULES, restrictionOf, validateDeck } from './deckRules.js';

const card = (cardNo, name, workNo = 'OS01') => ({ cardNo, name, workNo, type: 'CH' });
const rules = {
  ...RULES,
  banned: ['OS01/R01-001'],
  limited: { 'OS01/R01-002': 1, 同名カード: 2 },
};

test('restrictionOf matches by card number or name, banned first', () => {
  assert.deepEqual(restrictionOf(card('OS01/R01-001', 'A'), rules), { key: 'OS01/R01-001', max: 0 });
  assert.deepEqual(restrictionOf(card('OS01/R01-002', 'B'), rules), { key: 'OS01/R01-002', max: 1 });
  assert.deepEqual(restrictionOf(card('OS01/R01-050', '同名カード'), rules), { key: '同名カード', max: 2 });
  assert.equal(restrictionOf(card('OS01/R01-003', 'C'), rules), null);
  assert.equal(restrictionOf(card('OS01/R01-001', 'A')), null); // default RULES has no restrictions
});

test('validateDeck reports banned and over-limit cards', () => {
  const { errors } = validateDeck([
    { card: card('OS01/R01-001', 'A'), count: 1 },
    { card: card('OS01/R01-002', 'B'), count: 2 },
    { card: card('OS01/R01-050', '同名カード'), count: 2 },
    { card: card('OS01/R01-051', '同名カード'), count: 1 },
  ], rules);
  assert.ok(errors.includes('「A」為禁止卡，不能放入牌組'));
  assert.ok(errors.includes('「B」為限制卡，最多 1 張（目前 2 張）'));
  assert.ok(errors.includes('「同名カード」為限制卡，最多 2 張（目前 3 張）'));
});

test('validateDeck accepts limited cards within the limit', () => {
  const { errors } = validateDeck([{ card: card('OS01/R01-002', 'B'), count: 1 }], rules);
  assert.ok(!errors.some((e) => e.includes('禁止') || e.includes('限制')));
});
