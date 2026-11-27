import * as cheerio from 'cheerio';
import { getHtml } from './http.js';

function extractCardNos(html) {
  const $ = cheerio.load(html);
  const nos = [];
  $('a[href*="cardno="]').each((_, el) => {
    const href = $(el).attr('href');
    const m = href.match(/[?&]cardno=([^&]+)/);
    if (m) nos.push(decodeURIComponent(m[1]));
  });
  return nos;
}

/** Return every card number of an expansion (page 1 + AJAX pages). */
export async function fetchCardNos(expansion) {
  const exp = encodeURIComponent(expansion);
  const first = await getHtml(`/cardlist/searchresults/?expansion=${exp}&view=image`);
  const maxPage = Number(first.match(/max_page\s*=\s*(\d+)/)?.[1] ?? 1);

  const nos = extractCardNos(first);
  for (let page = 2; page <= maxPage; page++) {
    const html = await getHtml(`/cardlist/cardsearch_ex?expansion=${exp}&view=image&page=${page}`);
    nos.push(...extractCardNos(html));
  }
  return { maxPage, cardNos: [...new Set(nos)] };
}
