// DeckLog title list: https://decklog-en.bushiroad.com/system/app-ja/api/suggest/110
// Response: { "title_26": "HARUKAZE", ... }. The number is the `deck_param2`
// sent when publishing a deck (see 001.md), so we map it onto our OS works by name.
//
//   node src/decklog.js [--out <dir>]     standalone (also run at the end of index.js)

import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DECKLOG = 'https://decklog-en.bushiroad.com';
const GAME = 110; // WSR
export const SUGGEST_URL = `${DECKLOG}/system/app-ja/api/suggest/${GAME}`;
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const norm = (s) => String(s ?? '').normalize('NFKC').replace(/\s+/g, '').toLowerCase();

/** @returns {Promise<{id: number, name: string}[]>} sorted by id */
export async function fetchDecklogTitles() {
  let lastErr;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const res = await fetch(SUGGEST_URL, {
        headers: {
          'User-Agent': UA,
          Accept: 'application/json',
          Origin: DECKLOG,
          Referer: `${DECKLOG}/ja/create?c=${GAME}`,
        },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status} ${SUGGEST_URL}`);
      const data = await res.json();
      return Object.entries(data)
        .map(([key, name]) => ({ id: Number(key.replace(/^title_/, '')), key, name }))
        .filter((t) => Number.isFinite(t.id))
        .sort((a, b) => a.id - b.id);
    } catch (err) {
      lastErr = err;
      await sleep(1000 * 2 ** attempt);
    }
  }
  throw lastErr;
}

/**
 * Fetch the title list, attach our workNo (matched on neoStandard name) and write decklog.json.
 * @param {string} outDir   web/public/data
 * @param {{workNo: string, neoStandard: string|null}[]} works
 */
export async function writeDecklogTitles(outDir, works) {
  const titles = await fetchDecklogTitles();
  const byName = new Map(works.filter((w) => w.neoStandard).map((w) => [norm(w.neoStandard), w.workNo]));
  const list = titles.map((t) => ({ ...t, workNo: byName.get(norm(t.name)) ?? null }));
  const byWork = Object.fromEntries(list.filter((t) => t.workNo).map((t) => [t.workNo, t.id]));

  const file = path.join(outDir, 'decklog.json');
  await writeFile(file, JSON.stringify({ updatedAt: new Date().toISOString(), source: SUGGEST_URL, game: GAME, titles: list, byWork }, null, 2) + '\n');

  const unmatchedTitles = list.filter((t) => !t.workNo).map((t) => `${t.id}:${t.name}`);
  const unmatchedWorks = works.filter((w) => w.neoStandard && !byWork[w.workNo]).map((w) => w.workNo);
  return { file, count: list.length, matched: Object.keys(byWork).length, unmatchedTitles, unmatchedWorks };
}

// standalone
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const i = process.argv.indexOf('--out');
  const out = i > 0 ? path.resolve(process.argv[i + 1]) : path.resolve(here, '../../web/public/data');
  const index = JSON.parse(await readFile(path.join(out, 'expansions.json'), 'utf8').catch(() => '{}'));
  const r = await writeDecklogTitles(out, index.works ?? []);
  console.log(`DeckLog titles: ${r.count} (matched ${r.matched}) -> ${r.file}`);
  if (r.unmatchedTitles.length) console.warn(`  DeckLog titles without a work: ${r.unmatchedTitles.join(', ')}`);
  if (r.unmatchedWorks.length) console.warn(`  works without a DeckLog title: ${r.unmatchedWorks.join(', ')}`);
}
