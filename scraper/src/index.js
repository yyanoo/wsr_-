#!/usr/bin/env node
/**
 * Usage:
 *   node src/index.js --all
 *   node src/index.js --expansion R11 [--expansion R01-T]
 *   node src/index.js --all --force --out ../web/public/data --concurrency 2
 *
 * Output: cards/<workNo>.json (e.g. cards/OS11.json), one file per OS.
 * Cards from boosters, trial decks and PR of the same OS are merged into one file.
 */
import { mkdir, readFile, writeFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchExpansions } from './expansions.js';
import { fetchCardNos } from './list.js';
import { fetchCard } from './detail.js';
import { mapLimit } from './http.js';
import { mergeCards, isRaw } from './merge.js';
import { writeDecklogTitles } from './decklog.js';

const here = path.dirname(fileURLToPath(import.meta.url));

function parseArgs(argv) {
  const args = { all: false, force: false, expansions: [], out: path.resolve(here, '../../web/public/data'), concurrency: 2 };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--all') args.all = true;
    else if (a === '--expansion' || a === '-e') args.expansions.push(argv[++i]);
    else if (a === '--out') args.out = path.resolve(argv[++i]);
    else if (a === '--concurrency') args.concurrency = Number(argv[++i]);
    else if (a === '--force') args.force = true;
  }
  return args;
}

const readJson = async (file, fallback) => {
  try { return JSON.parse(await readFile(file, 'utf8')); } catch { return fallback; }
};
const writeJson = (file, data) => writeFile(file, JSON.stringify(data, null, 2), 'utf8');

/** Merge one expansion's cards into cards/<workNo>.json, replacing that expansion's previous cards. */
async function writeOsFiles(cardsDir, expansionCode, cards) {
  const byOs = new Map();
  for (const c of cards) {
    const os = c.workNo || 'UNKNOWN';
    if (!byOs.has(os)) byOs.set(os, []);
    byOs.get(os).push(c);
  }
  const written = [];
  for (const [os, list] of byOs) {
    const file = path.join(cardsDir, `${os}.json`);
    let existing = await readJson(file, []);
    if (isRaw(existing)) existing = mergeCards([], existing);
    await writeJson(file, mergeCards(existing, list, expansionCode));
    written.push(`${os}.json(+${list.length})`);
  }
  return written;
}

/** Build the OS index from the files on disk. */
async function buildWorks(cardsDir) {
  const files = (await readdir(cardsDir)).filter((f) => /\.json$/.test(f));
  const works = [];
  for (const f of files) {
    const cards = await readJson(path.join(cardsDir, f), []);
    if (!cards.length) continue;
    works.push({
      workNo: f.replace(/\.json$/, ''),
      neoStandard: cards.find((c) => c.neoStandard)?.neoStandard ?? null,
      count: cards.length,
      pictures: cards.reduce((n, c) => n + (c.pictures?.length ?? 1), 0),
      expansions: [...new Set(cards.flatMap((c) => c.expansions ?? [c.expansion]))],
      file: `cards/${f}`,
    });
  }
  return works.sort((a, b) => a.workNo.localeCompare(b.workNo, 'en', { numeric: true }));
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.all && args.expansions.length === 0) {
    console.error('Specify --all or --expansion <code>');
    process.exit(1);
  }

  const cardsDir = path.join(args.out, 'cards');
  const indexFile = path.join(args.out, 'expansions.json');
  const failuresFile = path.join(args.out, 'failures.json');
  await mkdir(cardsDir, { recursive: true });

  const expansions = await fetchExpansions();
  console.log(`Found ${expansions.length} expansions: ${expansions.map((e) => e.code).join(', ')}`);
  const targets = args.all ? expansions : expansions.filter((e) => args.expansions.includes(e.code));
  const missing = args.expansions.filter((c) => !expansions.some((e) => e.code === c));
  if (missing.length) console.warn(`Unknown expansion(s): ${missing.join(', ')}`);

  // Which expansions are done is tracked in expansions.json (count != null)
  const previous = (await readJson(indexFile, {})).expansions ?? [];
  const done = new Map(previous.filter((p) => p.count != null).map((p) => [p.code, p]));
  const failures = [];

  const writeIndex = async () => {
    await writeJson(indexFile, {
      updatedAt: new Date().toISOString(),
      expansions: expansions.map((e) => ({ ...e, count: done.get(e.code)?.count ?? null, scrapedAt: done.get(e.code)?.scrapedAt ?? null })),
      works: await buildWorks(cardsDir),
    });
    if (failures.length) await writeJson(failuresFile, failures);
  };

  for (const exp of targets) {
    if (!args.force && done.has(exp.code)) {
      console.log(`\n[${exp.code}] skip — already scraped (${done.get(exp.code).count} cards, use --force to re-scrape)`);
      continue;
    }

    const { maxPage, cardNos } = await fetchCardNos(exp.code);
    console.log(`\n[${exp.code}] ${exp.name}: ${cardNos.length} cards (${maxPage} pages)`);

    let n = 0;
    const cards = await mapLimit(cardNos, args.concurrency, async (no) => {
      try {
        return await fetchCard(no, exp.code);
      } catch (err) {
        failures.push({ expansion: exp.code, cardNo: no, error: String(err.message ?? err) });
        return null;
      } finally {
        n++;
        if (n % 20 === 0 || n === cardNos.length) process.stdout.write(`  ${n}/${cardNos.length}\r`);
      }
    });

    const ok = cards.filter(Boolean);
    const written = await writeOsFiles(cardsDir, exp.code, ok);
    done.set(exp.code, { code: exp.code, count: ok.length, scrapedAt: new Date().toISOString() });
    await writeIndex();
    console.log(`\n  saved ${ok.length} cards -> ${written.join(', ')}`);
  }

  await writeIndex();
  if (failures.length) console.warn(`\n${failures.length} card(s) failed — see failures.json`);

  // DeckLog title ids (deck_param2) -> decklog.json; failure here must not lose the card data
  try {
    const r = await writeDecklogTitles(args.out, await buildWorks(cardsDir));
    console.log(`\nDeckLog titles: ${r.count} (matched ${r.matched}) -> ${path.basename(r.file)}`);
    if (r.unmatchedTitles.length) console.warn(`  DeckLog titles without a work: ${r.unmatchedTitles.join(', ')}`);
    if (r.unmatchedWorks.length) console.warn(`  works without a DeckLog title: ${r.unmatchedWorks.join(', ')}`);
  } catch (err) {
    console.warn(`\nDeckLog titles not updated: ${err.message ?? err}`);
  }
  console.log('\nDone.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
