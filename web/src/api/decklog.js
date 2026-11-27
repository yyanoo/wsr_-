import { ApiError } from './http.js';

// Proxied by vite.config.js (dev / preview). Override with VITE_DECKLOG_BASE
// when deploying behind another proxy.
const DECKLOG_BASE = import.meta.env.VITE_DECKLOG_BASE ?? '/decklog';
export const DECKLOG_SITE = 'https://decklog-en.bushiroad.com';
const GAME = 110; // WSR on DeckLog

export const decklogViewUrl = (deckId) => `${DECKLOG_SITE}/ja/view/${deckId}`;

/**
 * Publish a deck to DeckLog (see 001.md).
 * @param {{ title: string, memo?: string, param1?: string, param2?: string, items: {cardNo: string, count: number}[] }} deck
 * @returns {Promise<{ status: string, id: number, deck_id: string }>}
 */
export async function publishDeck({ title, memo = '', param1 = 'N', param2 = '', items }) {
  const body = {
    id: '',
    title,
    post_deckrecipe: false,
    memo,
    deck_param1: param1,
    deck_param2: String(param2),
    add_param1: '',
    add_param2: '',
    no: items.map((i) => i.cardNo),
    num: items.map((i) => i.count),
    sub_no: [],
    sub_num: [],
    p_no: [],
    p_num: [],
    p_slot: [],
    has_session: false,
  };

  let res;
  try {
    res = await fetch(`${DECKLOG_BASE}/system/app-ja/api/publish/${GAME}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json;charset=UTF-8', Accept: 'application/json' },
      body: JSON.stringify(body),
    });
  } catch (err) {
    throw new ApiError(`無法連線到 DeckLog：${err.message}`, 0);
  }

  const text = await res.text();
  let data;
  try { data = JSON.parse(text); } catch { data = null; }

  if (!res.ok) throw new ApiError(`DeckLog 回應錯誤 (${res.status})${data?.message ? `：${data.message}` : ''}`, res.status);
  if (!data || data.status !== 'OK' || !data.deck_id) {
    throw new ApiError(`DeckLog 發佈失敗：${data?.message ?? data?.status ?? text.slice(0, 120)}`, res.status);
  }
  return data;
}
