import { BASE, getApi } from './http.js';
import { fetchExpansions } from './expansions.js';
import { fetchItem } from './list.js';

const IMAGE_BASE = `${BASE}/wordpress/wp-content/images/cardlist/`;
const TYPE = { 'キャラ': 'CH', 'イベント': 'EV', 'クライマックス': 'CX' };
const COLOR = { '黄': 'yellow', '緑': 'green', '赤': 'red', '青': 'blue', '紫': 'purple' };
const TRIGGER = {
  '☆': 'soul', 'ソウル': 'soul', 'プール': 'stock', 'カムバック': 'salvage', 'リターン': 'bounce', 'ドロー': 'draw',
  'トレジャー': 'treasure', 'ショット': 'shot', 'ゲート': 'gate', 'チョイス': 'choice',
};

const toInt = (s) => {
  const n = parseInt(String(s ?? '').replace(/[^\d-]/g, ''), 10);
  return Number.isNaN(n) ? null : n;
};
const clean = (s) => String(s ?? '').replace(/\r/g, '').replace(/<br\s*\/?>\n?/g, '\n').replace(/[ \t]+\n/g, '\n').trim();
const dash = (s) => (/^[-－]?$/.test(s) ? '' : s);

/** "OS11/R11-001SP" -> "OS11/R11-001" (strip variant suffix after the last digit) */
export const baseNoOf = (cardNo) => cardNo.replace(/(\d)[A-Za-z]+$/, '$1');

/** Convert an API list item into a raw card. `releaseDate` is the expansion's release date, if it has one. */
export function parseItem(item, releaseDate = null) {
  const no = item.card_number;
  const trigger = dash(clean(item.card_trigger)).split(/\s+/).filter(Boolean);
  return {
    cardNo: no,
    baseNo: baseNoOf(no),
    name: clean(item.card_name),
    kana: clean(item.card_name_kana),
    expansion: item.expansion,
    product: item.expansion_name,
    neoStandard: item.work_title_str,
    workNo: item.title_number,
    rarity: item.rare,
    type: TYPE[item.card_kind] ?? item.card_kind,
    color: COLOR[item.color] ?? (item.color || null),
    level: toInt(item.level),
    cost: toInt(item.cost),
    power: toInt(item.power),
    soul: toInt(item.soul) ?? 0,
    trigger: trigger.map((t) => TRIGGER[t] ?? t),
    traits: dash(clean(item.feature_text)).split(/\s+\/\s+|・/).map((s) => s.trim()).filter((s) => dash(s)),
    text: dash(clean(item.text)),
    flavor: dash(clean(item.flavor)),
    releaseDate,
    image: item.picture ? IMAGE_BASE + item.picture : null,
    url: `${BASE}/cardlist/?cardno=${encodeURIComponent(no)}&expansion=${encodeURIComponent(item.expansion)}`,
  };
}

/** Raw card for a list item. Only the detail API has the usable date that PR cards need. */
export async function toCard(item, expansionDate = null) {
  if (expansionDate) return parseItem(item, expansionDate);
  const { card } = await getApi('detail', { id: item.id });
  return parseItem(item, card?.valid_date ? card.valid_date.replace(/\//g, '-') : null);
}

let expansionDates;
/** Look up one card by number. */
export async function fetchCard(cardNo) {
  expansionDates ??= fetchExpansions().then((list) => new Map(list.map((e) => [e.code, e.releaseDate])));
  const item = await fetchItem(cardNo);
  return toCard(item, (await expansionDates).get(item.expansion));
}
