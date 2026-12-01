import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createPinia } from 'pinia';
import { useUiStore } from './ui.js';

const storage = new Map();
const attributes = {};
let prefersDark = false;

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
  globalThis.window = {
    matchMedia: (query) => {
      assert.equal(query, '(prefers-color-scheme: dark)');
      return { matches: prefersDark };
    },
  };
});

after(() => {
  delete globalThis.localStorage;
  delete globalThis.document;
  delete globalThis.window;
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

test('uses the system theme for missing or invalid preferences, but honors saved preferences', () => {
  storage.clear();
  prefersDark = true;
  const ui = useUiStore(createPinia());
  const warnings = [];
  ui.toast = (message) => warnings.push(message);

  ui.initializeTheme();
  assert.equal(attributes['data-bs-theme'], 'dark');
  assert.deepEqual(warnings, []);

  storage.set('wsr.theme', 'invalid');
  ui.initializeTheme();
  assert.equal(attributes['data-bs-theme'], 'dark');
  assert.deepEqual(warnings, ['已儲存的主題無效，使用系統預設']);

  storage.set('wsr.theme', 'light');
  ui.initializeTheme();
  assert.equal(attributes['data-bs-theme'], 'light');
  prefersDark = false;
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
  assert.deepEqual(warnings, ['無法讀取主題設定，使用系統預設', '無法儲存主題設定']);
});
