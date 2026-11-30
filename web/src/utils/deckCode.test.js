import { test } from 'node:test';
import assert from 'node:assert/strict';
import { artEntries, decodeDeck, deckToText, encodeDeck } from './deckCode.js';

test('splits base and alternate versions, including legacy selections', () => {
  assert.deepEqual(artEntries('A', 3, { AS: 2 }), [
    { cardNo: 'A', count: 1 },
    { cardNo: 'AS', count: 2 },
  ]);
  assert.deepEqual(artEntries('A', 3, 'AS'), [{ cardNo: 'AS', count: 3 }]);
  assert.deepEqual(artEntries('A', 2), [{ cardNo: 'A', count: 2 }]);
});

test('deck codes preserve version quantities and accept older decks', () => {
  const mixed = { name: 'Deck', entries: { A: 3 }, arts: { A: { AS: 2 } } };
  assert.deepEqual(decodeDeck(encodeDeck(mixed)), { name: 'Deck', entries: { A: 1, AS: 2 } });
  assert.deepEqual(decodeDeck(encodeDeck({ name: 'Old', entries: { A: 2 }, arts: { A: 'AS' } })), {
    name: 'Old', entries: { AS: 2 },
  });
  assert.deepEqual(decodeDeck(encodeDeck({ name: 'Old', entries: { A: 2 } })), {
    name: 'Old', entries: { A: 2 },
  });
});

test('text lists include each selected version', () => {
  const text = deckToText('Deck', [{
    card: { type: 'CH', name: 'Card' },
    count: 3,
    versions: [{ cardNo: 'A', count: 1 }, { cardNo: 'AS', count: 2 }],
  }]);
  assert.match(text, /1x A Card/);
  assert.match(text, /2x AS Card/);
});
