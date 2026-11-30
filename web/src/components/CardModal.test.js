import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createPinia } from 'pinia';
import { compile, createRenderer, nextTick, ssrContextKey } from 'vue';
import { parse } from '@vue/compiler-sfc';
import { createServer } from 'vite';
import vue from '@vitejs/plugin-vue';

let server;
let CardModal;
let useCardsStore;
let useDeckStore;
let useUiStore;
const storage = new Map();
const card = {
  cardNo: 'OS01/R01-001',
  name: 'Card',
  type: 'CH',
  level: 0,
  trigger: [],
  traits: [],
  pictures: [
    { cardNo: 'OS01/R01-001', rarity: 'RR', url: 'rr' },
    { cardNo: 'OS01/R01-001SP', rarity: 'SP', url: 'sp' },
    { cardNo: 'OS01/R01-001OFR', rarity: 'OFR', url: 'ofr' },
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
    server: { middlewareMode: true, hmr: false },
    appType: 'custom',
    ssr: { noExternal: ['bootstrap'] },
    optimizeDeps: { noDiscovery: true, include: [] },
    plugins: [{
      name: 'stub-bootstrap-modal',
      enforce: 'pre',
      resolveId(id) {
        if (id === 'bootstrap') return '\0stub-bootstrap-modal';
      },
      load(id) {
        if (id === '\0stub-bootstrap-modal') return 'export class Modal { show() {} }';
      },
    }, vue()],
  });
  ({ default: CardModal } = await server.ssrLoadModule('/src/components/CardModal.vue'));
  ({ useCardsStore } = await server.ssrLoadModule('/src/stores/cards.js'));
  ({ useDeckStore } = await server.ssrLoadModule('/src/stores/deck.js'));
  ({ useUiStore } = await server.ssrLoadModule('/src/stores/ui.js'));
  const source = await readFile(new URL('./CardModal.vue', import.meta.url), 'utf8');
  const render = compile(parse(source).descriptor.template.content, { hoistStatic: false });
  CardModal = { ...CardModal, render(_ctx, cache, _props, setup) { return render(setup, cache); } };
});

after(async () => {
  await server?.close();
  delete globalThis.localStorage;
});

function node(type, text = '') {
  return { type, text, props: {}, children: [], parent: null, addEventListener() {} };
}

function remove(child) {
  if (!child.parent) return;
  const siblings = child.parent.children;
  siblings.splice(siblings.indexOf(child), 1);
  child.parent = null;
}

function find(root, predicate) {
  if (predicate(root)) return root;
  for (const child of root.children) {
    const match = find(child, predicate);
    if (match) return match;
  }
}

test('choosing a picture immediately changes every existing copy without adding cards', async () => {
  storage.clear();
  const pinia = createPinia();
  const cards = useCardsStore(pinia);
  cards.cardsByWork.OS01 = [card];
  const deck = useDeckStore(pinia);
  const ui = useUiStore(pinia);
  const messages = [];
  ui.toast = (message) => messages.push(message);

  const renderer = createRenderer({
    createElement: (type) => node(type),
    createText: (text) => node('text', text),
    createComment: (text) => node('comment', text),
    insert(child, parent, anchor) {
      remove(child);
      const index = anchor ? parent.children.indexOf(anchor) : -1;
      parent.children.splice(index < 0 ? parent.children.length : index, 0, child);
      child.parent = parent;
    },
    remove,
    setText: (child, text) => { child.text = text; },
    setElementText: (child, text) => { child.text = text; child.children = []; },
    parentNode: (child) => child.parent,
    nextSibling: (child) => child.parent?.children[child.parent.children.indexOf(child) + 1] ?? null,
    patchProp: (child, key, previous, value) => { child.props[key] = value; },
  });
  const app = renderer.createApp(CardModal);
  app.use(pinia);
  app.provide(ssrContextKey, {});
  const root = node('root');
  try {
    app.mount(root);
    cards.detailCard = card;
    await nextTick();

    const clickVersion = async (cardNo) => {
      const button = find(root, (item) => item.type === 'button' && item.props.title === cardNo);
      assert.ok(button, `missing version button ${cardNo}`);
      button.props.onClick();
      await nextTick();
    };

    await clickVersion('OS01/R01-001SP');
    assert.equal(deck.total, 0);
    assert.equal(find(root, (item) => item.type === 'img').props.src, 'sp');
    assert.equal(storage.has('wsr.deck.draft'), false);

    deck.entries = { [card.cardNo]: 3 };
    deck.arts = { [card.cardNo]: { 'OS01/R01-001OFR': 1 } };
    await nextTick();
    await clickVersion('OS01/R01-001SP');
    assert.equal(deck.total, 3);
    assert.deepEqual(deck.items[0].versions, [{ cardNo: 'OS01/R01-001SP', count: 3 }]);
    assert.deepEqual(JSON.parse(storage.get('wsr.deck.draft')).arts, {
      [card.cardNo]: { 'OS01/R01-001SP': 3 },
    });
    assert.equal(messages.at(-1), '牌組中的此卡全部使用 SP 版本');

    await clickVersion(card.cardNo);
    assert.deepEqual(deck.items[0].versions, [{ cardNo: card.cardNo, count: 3 }]);
    assert.deepEqual(JSON.parse(storage.get('wsr.deck.draft')).arts, {});
  } finally {
    app.unmount();
  }
});
