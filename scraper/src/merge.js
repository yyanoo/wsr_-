/**
 * Card merge rule:
 *   - same name + same effect (only rarity / card number / art differs) -> ONE card, every version in `pictures`
 *     (covers OFR / SP / SEC / A versions, and PR / trial-deck reprints of a booster card)
 *   - same name + different effect -> different cards
 *
 * "Effect" = type, color, level, cost, power, soul, trigger, traits and ability text,
 * ignoring reminder text （…） and whitespace (the "A" version only omits reminder text).
 */
export const effectOf = (c) => JSON.stringify([
  c.type, c.color, c.level, c.cost, c.power, c.soul, c.trigger, c.traits,
  (c.text ?? '').replace(/（[^）]*）/g, '').replace(/\s+/g, ''),
]);

const keyOf = (c) => `${c.name}\u0000${effectOf(c)}`;

const pictureOf = (raw) => ({
  url: raw.image,
  cardNo: raw.cardNo,
  rarity: raw.rarity,
  expansion: raw.expansion,
  page: raw.url,
});

/**
 * Which version is the reference for the card's data / cardNo:
 * booster before trial deck before PR, plain version (cardNo === baseNo) before alt art.
 */
const rank = (cardNo, baseNo, expansion) => {
  const exp = /^R\d+$/.test(expansion) ? 0 : /-T$/.test(expansion) ? 1 : 2;
  return exp * 2 + (cardNo === baseNo ? 0 : 1);
};
const rankOfCard = (c) => {
  const p = c.pictures.find((x) => x.cardNo === c.cardNo);
  return rank(c.cardNo, c.baseNo, p?.expansion ?? c.expansion ?? 'PR');
};

const sortNo = (a, b) => a.cardNo.localeCompare(b.cardNo, 'en', { numeric: true });

/** Convert a raw scraped card into a merged card with a single picture. */
function fromRaw(raw) {
  const { image, url, rarity, ...rest } = raw;
  return { ...rest, pictures: [pictureOf(raw)] };
}

/** Combine two entries of the same card; data comes from the better-ranked one. */
function combine(a, b) {
  const [main, other] = rankOfCard(a) <= rankOfCard(b) ? [a, b] : [b, a];
  const pictures = [...main.pictures];
  for (const p of other.pictures) if (!pictures.some((x) => x.cardNo === p.cardNo)) pictures.push(p);
  return { ...main, pictures };
}

/**
 * @param {object[]} existing  merged cards already in the OS file
 * @param {object[]} rawCards  freshly scraped raw cards (from one expansion)
 * @param {string} [replaceExpansion]  drop this expansion's pictures from `existing` first
 */
export function mergeCards(existing, rawCards, replaceExpansion) {
  const map = new Map();
  const put = (card) => {
    const key = keyOf(card);
    map.set(key, map.has(key) ? combine(map.get(key), card) : card);
  };

  for (const card of existing) {
    const pictures = replaceExpansion ? card.pictures.filter((p) => p.expansion !== replaceExpansion) : card.pictures;
    if (!pictures.length) continue;
    // if the reference version was removed, promote the best remaining picture
    let c = { ...card, pictures: [...pictures] };
    if (!pictures.some((p) => p.cardNo === c.cardNo)) {
      const best = [...pictures].sort((x, y) => rank(x.cardNo, c.baseNo, x.expansion) - rank(y.cardNo, c.baseNo, y.expansion))[0];
      c = { ...c, cardNo: best.cardNo };
    }
    put(c);
  }
  for (const raw of rawCards) put(fromRaw(raw));

  const result = [...map.values()];
  for (const c of result) {
    c.pictures.sort((a, b) => (a.cardNo === c.cardNo ? -1 : b.cardNo === c.cardNo ? 1 : sortNo(a, b)));
    c.expansions = [...new Set(c.pictures.map((p) => p.expansion))];
    delete c.expansion;
  }
  return result.sort(sortNo);
}

/** True if the file still holds un-merged raw cards. */
export const isRaw = (cards) => cards.some((c) => !Array.isArray(c.pictures));

/** Re-apply the merge rule to an already-merged file (no re-scrape needed). */
export const remerge = (cards) => mergeCards(isRaw(cards) ? mergeCards([], cards) : cards, []);
