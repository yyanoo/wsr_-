/**
 * Deck construction rules — tentative, based on Weiß Schwarz.
 * TODO: confirm against the official WSR rule PDF (WSR_rule_1.05.pdf).
 */
export const RULES = {
  deckSize: 50,
  maxSameName: 4,
  maxClimax: 8,
  singleWork: true, // all cards from one OS (neoStandard)
  commonWorks: ['OS00', 'WSR'], // generic cards allowed in any deck (TODO: confirm)
  // Restricted cards. Keys are a card number (reference cardNo, covers its alt arts)
  // or a card name (covers every card with that name).
  banned: [],   // e.g. ['OS01/R01-001'] — cannot be used at all
  limited: {},  // e.g. { 'OS02/R02-010': 1 } — at most N copies
};

const matches = (card, key) => card.cardNo === key || card.name === key;

/**
 * Max copies allowed by the ban / limit lists: 0 = banned, N = limited, null = no restriction.
 * When several entries match, the strictest one wins.
 */
export function restrictionOf(card, rules = RULES) {
  if ((rules.banned ?? []).some((key) => matches(card, key))) return { key: rules.banned.find((k) => matches(card, k)), max: 0 };
  let found = null;
  for (const [key, max] of Object.entries(rules.limited ?? {})) {
    if (matches(card, key) && (found === null || max < found.max)) found = { key, max };
  }
  return found;
}

/**
 * @param {{ card: object, count: number }[]} items
 * @returns {{ ok: boolean, errors: string[], warnings: string[] }}
 */
export function validateDeck(items, rules = RULES) {
  const errors = [];
  const warnings = [];
  const total = items.reduce((n, i) => n + i.count, 0);

  if (total !== rules.deckSize) {
    errors.push(`牌組需為 ${rules.deckSize} 張（目前 ${total} 張）`);
  }

  const byName = new Map();
  for (const { card, count } of items) byName.set(card.name, (byName.get(card.name) ?? 0) + count);
  for (const [name, n] of byName) {
    if (n > rules.maxSameName) errors.push(`同名卡「${name}」最多 ${rules.maxSameName} 張（目前 ${n} 張）`);
  }

  // ban / limit lists: count copies per restriction key (a name key spans several cardNos)
  const restricted = new Map();
  for (const { card, count } of items) {
    const r = restrictionOf(card, rules);
    if (!r) continue;
    const entry = restricted.get(r.key) ?? { ...r, name: card.name, count: 0 };
    entry.count += count;
    restricted.set(r.key, entry);
  }
  for (const { name, max, count } of restricted.values()) {
    if (max === 0) errors.push(`「${name}」為禁止卡，不能放入牌組`);
    else if (count > max) errors.push(`「${name}」為限制卡，最多 ${max} 張（目前 ${count} 張）`);
  }

  const cx = items.filter((i) => i.card.type === 'CX').reduce((n, i) => n + i.count, 0);
  if (cx > rules.maxClimax) errors.push(`高潮卡最多 ${rules.maxClimax} 張（目前 ${cx} 張）`);
  else if (total >= rules.deckSize && cx < rules.maxClimax) warnings.push(`高潮卡只有 ${cx} 張（一般為 ${rules.maxClimax} 張）`);

  if (rules.singleWork) {
    const works = new Set(items.map((i) => i.card.workNo).filter((w) => !rules.commonWorks.includes(w)));
    if (works.size > 1) errors.push(`牌組只能使用單一作品（目前：${[...works].join('、')}）`);
  }

  const today = new Date().toISOString().slice(0, 10);
  for (const { card } of items) {
    if (card.releaseDate && card.releaseDate > today) warnings.push(`「${card.name}」${card.releaseDate} 才可使用`);
  }

  return { ok: errors.length === 0, errors, warnings };
}
