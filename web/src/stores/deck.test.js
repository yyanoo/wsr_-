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
  workNo: 'OS01',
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

test('the first card sets the work and emptying the deck clears it', () => {
  storage.clear();
  const pinia = createPinia();
  const cards = useCardsStore(pinia);
  const other = { ...card, cardNo: 'OS02/R02-001', workNo: 'OS02', name: 'Other', pictures: [{ cardNo: 'OS02/R02-001' }] };
  cards.cardsByWork = { OS01: [card], OS02: [other] };
  cards.currentWork = 'OS01';
  const deck = useDeckStore(pinia);

  deck.newDeck();
  assert.equal(deck.workNo, null);
  assert.equal(deck.add(other), null);
  assert.equal(deck.workNo, 'OS02');
  assert.equal(JSON.parse(storage.get('wsr.deck.draft')).workNo, 'OS02');
  assert.equal(deck.add(card), null);
  assert.equal(deck.workNo, 'OS02');

  deck.remove(other.cardNo);
  assert.equal(deck.workNo, 'OS02');
  deck.remove(card.cardNo);
  assert.equal(deck.workNo, null);
  assert.equal(JSON.parse(storage.get('wsr.deck.draft')).workNo, null);
  assert.equal(cards.currentWork, 'OS01');

  assert.equal(deck.add(card), null);
  assert.equal(deck.workNo, 'OS01');
  deck.clear();
  assert.equal(deck.workNo, null);
  assert.equal(cards.currentWork, 'OS01');
  assert.equal(deck.add(other), null);
  assert.equal(deck.workNo, 'OS02');
  deck.newDeck();
  assert.equal(deck.workNo, null);
  assert.equal(cards.currentWork, 'OS01');
});

test('old empty drafts and saved decks do not retain a work', async () => {
  storage.clear();
  storage.set('wsr.deck.draft', JSON.stringify({ workNo: 'OS01', entries: {} }));
  storage.set('wsr.deck.saved', JSON.stringify([
    { id: 'empty', name: 'Empty', workNo: 'OS01', entries: {}, arts: {} },
  ]));
  const pinia = createPinia();
  const deck = useDeckStore(pinia);
  assert.equal(deck.workNo, null);
  await deck.openDeck('empty');
  assert.equal(deck.workNo, null);
  assert.equal(JSON.parse(storage.get('wsr.deck.draft')).workNo, null);
  assert.equal(deck.add({
    ...card,
    cardNo: 'OS02/R02-001',
    workNo: 'OS02',
    pictures: [{ cardNo: 'OS02/R02-001' }],
  }), null);
  assert.equal(deck.workNo, 'OS02');
});

test('banned and limited cards are refused when adding', async () => {
  const { RULES } = await server.ssrLoadModule('/src/utils/deckRules.js');
  const saved = { banned: RULES.banned, limited: RULES.limited };
  RULES.banned = [card.cardNo];
  RULES.limited = {};
  try {
    storage.clear();
    const pinia = createPinia();
    useCardsStore(pinia).cardsByWork.OS01 = [card];
    const deck = useDeckStore(pinia);
    assert.equal(deck.add(card), '「Card」為禁止卡');
    assert.equal(deck.total, 0);

    RULES.banned = [];
    RULES.limited = { [card.cardNo]: 1 };
    assert.equal(deck.add(card), null);
    assert.equal(deck.add(card, 'OS01/R01-001SP'), '「Card」為限制卡，最多 1 張');
    assert.equal(deck.total, 1);
  } finally {
    Object.assign(RULES, saved);
  }
});
