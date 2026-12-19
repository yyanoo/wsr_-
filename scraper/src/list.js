import { getApi } from './http.js';

const PER_PAGE = 100;

/** Every item of a card search, following the pages. Throws if the result is incomplete. */
async function fetchAll(query) {
  const items = new Map();
  let total = 0;
  for (let page = 1; ; page++) {
    const data = await getApi('list', { ...query, sort: 'new', page, per_page: PER_PAGE });
    total = data.total;
    for (const item of data.items) items.set(item.card_number, item);
    if (!data.items.length || page * data.per_page >= total) break;
  }
  if (items.size !== total) throw new Error(`Incomplete card list: got ${items.size} of ${total}`);
  return [...items.values()];
}

/** Cards of one expansion, e.g. R14. */
export const fetchExpansionItems = async (code) =>
  (await fetchAll({ title: code })).filter((i) => i.expansion === code);

/** Cards of one work (booster + trial deck + PR), e.g. OS14. */
export const fetchWorkItems = async (workNo) =>
  (await fetchAll({ keyword: workNo, 'keyword_type[]': 'no' })).filter((i) => i.title_number === workNo);

/** Find a single card by its exact number. */
export async function fetchItem(cardNo) {
  const item = (await fetchAll({ keyword: cardNo, 'keyword_type[]': 'no' })).find((i) => i.card_number === cardNo);
  if (!item) throw new Error(`Card not found: ${cardNo}`);
  return item;
}
