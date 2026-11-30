/**
 * Deck code: "name|OS01/R01-001*4,OS01/R01-002*2" -> UTF-8 -> base64url
 */
const toB64Url = (str) => {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  bytes.forEach((b) => { bin += String.fromCharCode(b); });
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const fromB64Url = (code) => {
  const b64 = code.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
};

/** Split a card's total into its base version and selected alternate versions. */
export function artEntries(cardNo, count, selection) {
  if (typeof selection === 'string') return [{ cardNo: selection, count }];
  const alternatives = Object.entries(selection ?? {}).map(([no, n]) => ({ cardNo: no, count: n }));
  const baseCount = count - alternatives.reduce((sum, item) => sum + item.count, 0);
  return [
    ...(baseCount > 0 ? [{ cardNo, count: baseCount }] : []),
    ...alternatives.filter((item) => item.count > 0),
  ];
}

/** @param {{ name: string, entries: Record<string, number>, arts?: Record<string, string|Record<string, number>> }} deck */
export function encodeDeck(deck) {
  const body = Object.entries(deck.entries)
    .flatMap(([no, n]) => artEntries(no, n, deck.arts?.[no]))
    .map(({ cardNo, count }) => `${cardNo}*${count}`).join(',');
  return toB64Url(`${deck.name ?? ''}|${body}`);
}

/** @returns {{ name: string, entries: Record<string, number> }} */
export function decodeDeck(code) {
  let text;
  try {
    text = fromB64Url(code.trim());
  } catch {
    throw new Error('牌組代碼格式錯誤');
  }
  const sep = text.indexOf('|');
  if (sep < 0) throw new Error('牌組代碼格式錯誤');
  const entries = {};
  for (const part of text.slice(sep + 1).split(',').filter(Boolean)) {
    const [no, n] = part.split('*');
    const count = parseInt(n, 10);
    if (!no || !(count > 0)) throw new Error('牌組代碼格式錯誤');
    entries[no] = count;
  }
  return { name: text.slice(0, sep), entries };
}

/** Plain-text deck list, grouped by type. */
export function deckToText(name, items) {
  const lines = [`# ${name || '未命名牌組'}`];
  for (const [type, label] of [['CH', '角色'], ['EV', '事件'], ['CX', '高潮']]) {
    const group = items.filter((i) => i.card.type === type);
    if (!group.length) continue;
    lines.push('', `## ${label}（${group.reduce((n, i) => n + i.count, 0)}）`);
    for (const { card, versions } of group) {
      for (const { cardNo, count } of versions) lines.push(`${count}x ${cardNo} ${card.name}`);
    }
  }
  return lines.join('\n');
}
