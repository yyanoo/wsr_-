// Fill releaseDate / products for cards that have no releaseDate, by re-reading their reference page.
// Writes each OS file as soon as it is done.  Usage: node src/backfill-dates.js
import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchCard } from './detail.js';
import { mapLimit } from './http.js';

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../web/public/data/cards');
let failed = 0;

for (const f of (await readdir(dir)).filter((f) => f.endsWith('.json')).sort()) {
  const file = path.join(dir, f);
  const cards = JSON.parse(await readFile(file, 'utf8'));
  const todo = cards.filter((c) => !c.releaseDate);
  if (!todo.length) { console.log(`${f}: ok`); continue; }

  let filled = 0;
  await mapLimit(todo, 2, async (c) => {
    const pic = c.pictures.find((p) => p.cardNo === c.cardNo) ?? c.pictures[0];
    try {
      const fresh = await fetchCard(pic.cardNo, pic.expansion);
      c.products = fresh.products;
      if (fresh.releaseDate) { c.releaseDate = fresh.releaseDate; filled++; }
    } catch (err) {
      failed++;
      console.warn(`  ${pic.cardNo}: ${err.message}`);
    }
  });
  await writeFile(file, JSON.stringify(cards, null, 2), 'utf8');
  console.log(`${f}: filled ${filled}/${todo.length}`);
}
console.log(failed ? `Done, ${failed} failed` : 'Done.');
