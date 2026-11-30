import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createPinia } from 'pinia';
import { useUiStore } from './ui.js';

const storage = new Map();
const attributes = {};

before(() => {
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key) => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, value),
    },
  });
  globalThis.document = {
    documentElement: { setAttribute: (name, value) => { attributes[name] = value; } },
  };
});

after(() => {
  delete globalThis.localStorage;
  delete globalThis.document;
});

test('defaults to light and persists theme changes across store instances', () => {
  storage.clear();
  const ui = useUiStore(createPinia());
  ui.initializeTheme();
  assert.equal(attributes['data-bs-theme'], 'light');

  ui.toggleTheme();
  assert.equal(attributes['data-bs-theme'], 'dark');
  assert.equal(storage.get('wsr.theme'), 'dark');

  const restored = useUiStore(createPinia());
  restored.initializeTheme();
  assert.equal(restored.theme, 'dark');
  restored.toggleTheme();
  assert.equal(attributes['data-bs-theme'], 'light');
  assert.equal(storage.get('wsr.theme'), 'light');
});

test('warns when theme storage is unavailable', () => {
  const ui = useUiStore(createPinia());
  const warnings = [];
  ui.toast = (message) => warnings.push(message);
  localStorage.getItem = () => { throw new Error('unavailable'); };
  localStorage.setItem = () => { throw new Error('unavailable'); };
  ui.initializeTheme();
  ui.toggleTheme();
  assert.equal(attributes['data-bs-theme'], 'dark');
  assert.deepEqual(warnings, ['無法讀取主題設定，使用淺色模式', '無法儲存主題設定']);
});
