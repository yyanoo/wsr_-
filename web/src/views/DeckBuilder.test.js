import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createPinia } from 'pinia';
import { createRenderer, nextTick, ssrContextKey } from 'vue';
import { routeLocationKey, routerKey } from 'vue-router';
import { createServer } from 'vite';
import vue from '@vitejs/plugin-vue';

let server;
let DeckBuilder;
let useCardsStore;
let useFiltersStore;

before(async () => {
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: () => null, setItem: () => {} },
  });
  server = await createServer({
    configFile: false,
    server: { middlewareMode: true, hmr: false },
    appType: 'custom',
    optimizeDeps: { noDiscovery: true, include: [] },
    plugins: [{
      name: 'stub-child-components',
      enforce: 'pre',
      resolveId(id) {
        if (id.startsWith('../components/')) return '\0stub-child-component';
      },
      load(id) {
        if (id === '\0stub-child-component') return 'export default {}';
      },
    }, vue()],
  });
  ({ default: DeckBuilder } = await server.ssrLoadModule('/src/views/DeckBuilder.vue'));
  ({ useCardsStore } = await server.ssrLoadModule('/src/stores/cards.js'));
  ({ useFiltersStore } = await server.ssrLoadModule('/src/stores/filters.js'));
});

after(async () => {
  await server?.close();
  delete globalThis.localStorage;
});

test('complete work numbers switch the pool; partial and unmatched searches do not', async () => {
  const pinia = createPinia();
  const cards = useCardsStore(pinia);
  cards.works = [{ workNo: 'OS01' }, { workNo: 'OS02' }, { workNo: 'WSR' }];
  cards.cardsByWork = { OS01: [], OS02: [], WSR: [] };
  cards.currentWork = 'OS01';
  const filters = useFiltersStore(pinia);
  const renderer = createRenderer({
    createComment: (text) => ({ text }),
    insert: () => {},
    remove: () => {},
    setText: () => {},
    setElementText: () => {},
    createElement: () => ({}),
    createText: () => ({}),
    parentNode: () => null,
    nextSibling: () => null,
    patchProp: () => {},
  });
  const app = renderer.createApp({ ...DeckBuilder, render: () => null });
  app.use(pinia);
  app.provide(ssrContextKey, {});
  app.provide(routerKey, { isReady: async () => {}, replace: () => {} });
  app.provide(routeLocationKey, { query: {} });
  try {
    app.mount({});
    await new Promise((resolve) => setImmediate(resolve));
    const state = app._instance.setupState;
    filters.keyword = 'test';

    state.workSearch = '0';
    await nextTick();
    assert.equal(cards.currentWork, 'OS01');
    assert.equal(filters.keyword, 'test');
    assert.equal(state.matchingWorks.length, 2);

    state.workSearch = '02';
    await nextTick();
    assert.equal(cards.currentWork, 'OS02');
    assert.equal(filters.keyword, '');
    assert.deepEqual(state.matchingWorks.map((work) => work.workNo), ['OS02']);

    state.workSearch = '99';
    await nextTick();
    assert.equal(cards.currentWork, 'OS02');
    assert.equal(state.matchingWorks.length, 0);

    state.workSearch = '';
    await nextTick();
    assert.equal(cards.currentWork, 'OS02');
    // generic works (OS00 / WSR) are loaded but not listed
    assert.deepEqual(state.matchingWorks.map((work) => work.workNo), ['OS01', 'OS02']);

    state.workSearch = '01';
    await nextTick();
    assert.equal(cards.currentWork, 'OS01');

    state.workSearch = '';
    await nextTick();
    await state.choose('WSR');
    assert.equal(cards.currentWork, 'WSR');
  } finally {
    app.unmount();
  }
});
