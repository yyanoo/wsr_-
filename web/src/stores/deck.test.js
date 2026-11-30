import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createPinia } from 'pinia';
import { createServer } from 'vite';

let server;
let useCardsStore;
let useDeckStore;
const storage = new Map();
const card = {
  cardNo: 'OS01/R01-001',
  name: 'Card',
  type: 'CH',
  level: 0,
  pictures: [
    { cardNo: 'OS01/R01-001', rarity: 'RR' },
    { cardNo: 'OS01/R01-001OFR', rarity: 'OFR' },
    { cardNo: 'OS01/R01-001SP', rarity: 'SP' },
  ],
};

before(async () => {
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key) => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, value),
    },
  });
  server = await createServer({
    configFile: false,
    server: { middlewareMode: true },
    appType: 'custom',
    optimizeDeps: { noDiscovery: true, include: [] },
  });
  ({ useCardsStore } = await server.ssrLoadModule('/src/stores/cards.js'));
  ({ useDeckStore } = await server.ssrLoadModule('/src/stores/deck.js'));
});

after(async () => {
  await server?.close();
  delete globalThis.localStorage;
});

test('switching versions preserves total and persists the allocation', () => {
  storage.clear();
  const pinia = createPinia();
  useCardsStore(pinia).cardsByWork.OS01 = [card];
  const deck = useDeckStore(pinia);
  deck.entries = { [card.cardNo]: 2 };
  deck.switchVersion(card, card.cardNo, 'OS01/R01-001SP');
  assert.equal(deck.total, 2);
  assert.deepEqual(deck.items[0].versions, [
    { cardNo: card.cardNo, count: 1 },
    { cardNo: 'OS01/R01-001SP', count: 1 },
  ]);
  deck.switchVersion(card, card.cardNo, 'OS01/R01-001OFR');
  deck.switchVersion(card, 'OS01/R01-001SP', 'OS01/R01-001OFR');
  assert.equal(deck.total, 2);
  assert.deepEqual(deck.items[0].versions, [{ cardNo: 'OS01/R01-001OFR', count: 2 }]);
  assert.deepEqual(JSON.parse(storage.get('wsr.deck.draft')).arts, {
    [card.cardNo]: { 'OS01/R01-001OFR': 2 },
  });
  deck.switchVersion(card, 'OS01/R01-001OFR', card.cardNo);
  assert.equal(deck.total, 2);
  assert.deepEqual(deck.items[0].versions, [
    { cardNo: card.cardNo, count: 1 },
    { cardNo: 'OS01/R01-001OFR', count: 1 },
  ]);
});

test('switching rejects absent or invalid versions without changing the deck', () => {
  storage.clear();
  const pinia = createPinia();
  useCardsStore(pinia).cardsByWork.OS01 = [card];
  const deck = useDeckStore(pinia);
  deck.entries = { [card.cardNo]: 1 };
  assert.throws(() => deck.switchVersion(card, 'OS01/R01-001SP', card.cardNo));
  assert.throws(() => deck.switchVersion(card, card.cardNo, 'unknown'));
  assert.equal(deck.total, 1);
  assert.deepEqual(deck.items[0].versions, [{ cardNo: card.cardNo, count: 1 }]);
});
