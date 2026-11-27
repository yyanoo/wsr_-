import * as cheerio from 'cheerio';
import { getHtml } from './http.js';

const CATEGORY = { 1: 'booster', 2: 'trial', 99: 'pr' };

/** Parse the expansion <select> on /cardlist/ into a list. */
export async function fetchExpansions() {
  const $ = cheerio.load(await getHtml('/cardlist/'));
  const list = [];
  $('select[name="expansion"] option').each((_, el) => {
    const code = $(el).attr('value');
    if (!code) return;
    const category = $(el).attr('data-category');
    list.push({
      code,
      name: $(el).text().trim(),
      category: CATEGORY[category] ?? category ?? null,
    });
  });
  // Fallback: any <option> whose value looks like an expansion code
  if (list.length === 0) {
    $('option[data-category]').each((_, el) => {
      const code = $(el).attr('value');
      if (code) list.push({ code, name: $(el).text().trim(), category: CATEGORY[$(el).attr('data-category')] ?? null });
    });
  }
  // The page has more than one search form, so dedupe by code
  return [...new Map(list.map((e) => [e.code, e])).values()];
}
