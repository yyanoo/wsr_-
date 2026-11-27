// Re-apply the current merge rule to every OS file (no re-scrape): node src/merge-existing.js
import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { remerge } from './merge.js';

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../web/public/data/cards');
for (const f of (await readdir(dir)).filter((f) => f.endsWith('.json'))) {
  const file = path.join(dir, f);
  const cards = JSON.parse(await readFile(file, 'utf8'));
  const merged = remerge(cards);
  await writeFile(file, JSON.stringify(merged, null, 2), 'utf8');
  console.log(`${f}: ${cards.length} -> ${merged.length} cards`);
}
