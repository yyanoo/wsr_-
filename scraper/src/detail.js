import * as cheerio from 'cheerio';
import { BASE, getHtml } from './http.js';

const TYPE = { 'キャラ': 'CH', 'イベント': 'EV', 'クライマックス': 'CX' };
const COLOR = { '黄': 'yellow', '緑': 'green', '赤': 'red', '青': 'blue', '紫': 'purple' };

const toInt = (s) => {
  const n = parseInt(String(s ?? '').replace(/[^\d-]/g, ''), 10);
  return Number.isNaN(n) ? null : n;
};
const iconName = (src = '') => src.split('/').pop().replace(/\.\w+$/, '');

/** "OS11/R11-001SP" -> "OS11/R11-001" (strip variant suffix after the last digit) */
export const baseNoOf = (cardNo) => cardNo.replace(/(\d)[A-Za-z]+$/, '$1');

export async function fetchCard(cardNo, expansion) {
  const url = `/cardlist/?cardno=${encodeURIComponent(cardNo)}&expansion=${encodeURIComponent(expansion)}`;
  const html = await getHtml(url);
  return parseCard(html, { cardNo, expansion, url: BASE + url });
}

export function parseCard(html, { cardNo, expansion, url }) {
  const $ = cheerio.load(html);
  const root = $('.cardlist-Result .result-Item').first();
  if (!root.length) throw new Error(`No card body for ${cardNo}`);

  const heading = root.find('.item-Heading').first();
  const kana = heading.find('span').text().trim();
  const name = heading.clone().children('span').remove().end().text().trim();

  // dt label -> dd element
  const fields = {};
  root.find('dl .dl-Item').each((_, el) => {
    const label = $(el).find('dt').text().trim();
    fields[label] = $(el).find('dd');
  });
  const text = (label) => fields[label]?.text().trim() ?? '';
  const icons = (label) => (fields[label]?.find('img').toArray() ?? []).map((img) => ({
    alt: $(img).attr('alt') ?? '',
    name: iconName($(img).attr('src')),
  }));

  const ddHtmlText = (label) => {
    const dd = fields[label];
    if (!dd) return '';
    const p = dd.find('p').first().length ? dd.find('p').first() : dd;
    // keep <br> as newline, keep icon alt text inline
    p.find('br').replaceWith('\n');
    p.find('img').each((_, img) => $(img).replaceWith(`[${$(img).attr('alt') || iconName($(img).attr('src'))}]`));
    return p.text().replace(/[ \t]+\n/g, '\n').trim();
  };

  const colorIcon = icons('色')[0];
  const triggerVal = text('トリガー');
  const traitsRaw = text('特徴');
  const img = root.find('.item-Thumbnail img').attr('src');
  const dateRaw = text('使用可能日');

  // 収録商品: [{ date, title }] — older sets have no 使用可能日, so fall back to the earliest product date
  const products = $('.detail-ProductsList .productsList-Item').toArray().map((el) => ({
    date: $(el).find('.date').text().trim().replace(/\./g, '-') || null,
    title: $(el).find('.title').text().trim(),
  }));
  const productDates = products.map((p) => p.date).filter(Boolean).sort();

  const no = text('カード番号') || cardNo;
  return {
    cardNo: no,
    baseNo: baseNoOf(no),
    name,
    kana,
    expansion,
    product: text('商品名'),
    neoStandard: text('ネオスタンダード区分'),
    workNo: text('作品番号'),
    rarity: text('レアリティ'),
    type: TYPE[text('種類')] ?? text('種類'),
    color: colorIcon ? (COLOR[colorIcon.alt] ?? colorIcon.name) : null,
    level: toInt(text('レベル')),
    cost: toInt(text('コスト')),
    power: toInt(text('パワー')),
    soul: icons('ソウル').length,
    trigger: triggerVal === '-' ? [] : icons('トリガー').map((i) => i.name || i.alt),
    traits: traitsRaw && traitsRaw !== '-' ? traitsRaw.split('・').map((s) => s.trim()).filter(Boolean) : [],
    text: ddHtmlText('テキスト'),
    flavor: text('フレーバー').replace(/^-$/, ''),
    releaseDate: dateRaw ? dateRaw.replace(/\//g, '-') : (productDates[0] ?? null),
    products,
    image: img ? new URL(img, BASE).href : null,
    url,
  };
}
