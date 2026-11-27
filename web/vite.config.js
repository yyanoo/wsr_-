import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';

// DeckLog does not allow cross-origin calls from the browser, and a browser
// cannot set Origin / Referer / User-Agent itself, so the dev / preview server
// proxies /decklog/* to decklog-en.bushiroad.com with the headers it expects.
const DECKLOG = 'https://decklog-en.bushiroad.com';
const decklogProxy = {
  '/decklog': {
    target: DECKLOG,
    changeOrigin: true,
    secure: true,
    rewrite: (path) => path.replace(/^\/decklog/, ''),
    headers: {
      Origin: DECKLOG,
      Referer: `${DECKLOG}/ja/create?c=110`,
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36',
    },
  },
};

export default defineConfig({
  plugins: [vue()],
  base: './',
  server: { proxy: decklogProxy },
  preview: { proxy: decklogProxy },
});
