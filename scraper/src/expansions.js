import { getApi } from './http.js';

const CATEGORY = { pack: 'booster', deck: 'trial', pr: 'pr' };
const categoryOf = (code, type) =>
  (code === 'PR' ? 'pr' : /-T$/.test(code) ? 'trial' : /^R\d+$/.test(code) ? 'booster' : CATEGORY[type] ?? type ?? null);

/** Expansion list from the search form, with release dates from the product list. */
export async function fetchExpansions() {
  const form = await getApi('createSearchForm');
  const fields = (form.items ?? []).flatMap((g) => g.fields ?? []);
  const titles = fields.find((f) => f.name === 'title')?.master ?? {};

  const { products = [] } = await getApi('products');
  const byCode = new Map(products.flatMap((y) => y.items ?? []).map((p) => [p.code, p]));

  return Object.entries(titles).map(([code, name]) => ({
    code,
    name: String(name).trim(),
    category: categoryOf(code, byCode.get(code)?.type),
    releaseDate: byCode.get(code)?.date?.replace(/\./g, '-') || null,
  }));
}
