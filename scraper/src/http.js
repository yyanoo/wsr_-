export const BASE = 'https://ws-rose.com';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36';

const DELAY_MS = Number(process.env.DELAY_MS ?? 600);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Call the card list JSON API, e.g. getApi('list', { title: 'R14' }). */
export async function getApi(endpoint, params = {}) {
  const qs = new URLSearchParams(params).toString();
  return JSON.parse(await getText(`/manage/card-list-user/${endpoint}${qs ? `?${qs}` : ''}`));
}

/** GET a URL as text with retry and polite delay. */
async function getText(url) {
  const full = url.startsWith('http') ? url : BASE + url;
  let lastErr;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      await sleep(DELAY_MS + Math.random() * 400);
      const res = await fetch(full, { headers: { 'User-Agent': UA, 'Accept-Language': 'ja,en;q=0.8' } });
      if (!res.ok) throw new Error(`HTTP ${res.status} ${full}`);
      return await res.text();
    } catch (err) {
      lastErr = err;
      await sleep(1000 * 2 ** attempt);
    }
  }
  throw lastErr;
}

/** Run async fn over items with limited concurrency. */
export async function mapLimit(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i], i);
    }
  });
  await Promise.all(workers);
  return results;
}
