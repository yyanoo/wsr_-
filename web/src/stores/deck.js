import { defineStore } from 'pinia';
import { useCardsStore, workNoOf } from './cards.js';
import { RULES, validateDeck } from '../utils/deckRules.js';
import { encodeDeck, decodeDeck } from '../utils/deckCode.js';
import { publishDeck } from '../api/decklog.js';

const DRAFT_KEY = 'wsr.deck.draft';
const SAVED_KEY = 'wsr.deck.saved';

const load = (key, fallback) => {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
};
const save = (key, value) => {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage unavailable */ }
};

const emptyDeck = () => ({ id: null, name: '', workNo: null, entries: {}, arts: {}, published: null });
const TYPE_ORDER = { CH: 0, EV: 1, CX: 2 };

export const useDeckStore = defineStore('deck', {
  state: () => ({
    ...emptyDeck(),
    ...load(DRAFT_KEY, {}),
    saved: load(SAVED_KEY, []), // [{ id, name, workNo, entries, arts, updatedAt }]
  }),

  getters: {
    /** [{ card, count, art }] sorted by type, level, cardNo */
    items(state) {
      const map = useCardsStore().cardMap;
      return Object.entries(state.entries)
        .map(([no, count]) => {
          const card = map.get(no);
          if (!card) return null;
          const art = card.pictures.find((p) => p.cardNo === state.arts[no]) ?? card.pictures[0];
          return { card, count, art };
        })
        .filter(Boolean)
        .sort((a, b) => TYPE_ORDER[a.card.type] - TYPE_ORDER[b.card.type]
          || (a.card.level ?? 9) - (b.card.level ?? 9)
          || a.card.cardNo.localeCompare(b.card.cardNo, 'en', { numeric: true }));
    },
    missing(state) {
      const map = useCardsStore().cardMap;
      return Object.keys(state.entries).filter((no) => !map.has(no));
    },
    total: (state) => Object.values(state.entries).reduce((n, c) => n + c, 0),
    countOf: (state) => (cardNo) => state.entries[cardNo] ?? 0,
    nameCount() {
      const m = new Map();
      for (const { card, count } of this.items) m.set(card.name, (m.get(card.name) ?? 0) + count);
      return m;
    },
    validation() {
      return validateDeck(this.items);
    },
    stats() {
      const s = { levels: { 0: 0, 1: 0, 2: 0, 3: 0 }, types: { CH: 0, EV: 0, CX: 0 }, colors: {}, triggers: {}, soulTriggers: 0 };
      for (const { card, count } of this.items) {
        s.types[card.type] = (s.types[card.type] ?? 0) + count;
        if (card.type !== 'CX' && card.level != null) s.levels[card.level] = (s.levels[card.level] ?? 0) + count;
        s.colors[card.color] = (s.colors[card.color] ?? 0) + count;
        for (const t of card.trigger) s.triggers[t] = (s.triggers[t] ?? 0) + count;
        s.soulTriggers += card.trigger.filter((t) => t === 'soul').length * count;
      }
      return s;
    },
    code(state) {
      return encodeDeck({ name: state.name, entries: state.entries });
    },
  },

  actions: {
    persist() {
      const { id, name, workNo, entries, arts, published } = this;
      save(DRAFT_KEY, { id, name, workNo, entries, arts, published });
    },

    /** @returns {string|null} error message when the card cannot be added */
    add(card) {
      if (this.total >= RULES.deckSize) return `牌組已達 ${RULES.deckSize} 張`;
      if ((this.nameCount.get(card.name) ?? 0) >= RULES.maxSameName) return `同名卡最多 ${RULES.maxSameName} 張`;
      if (card.type === 'CX' && this.stats.types.CX >= RULES.maxClimax) return `高潮卡最多 ${RULES.maxClimax} 張`;
      this.entries[card.cardNo] = (this.entries[card.cardNo] ?? 0) + 1;
      if (!this.workNo) this.workNo = card.workNo;
      this.persist();
      return null;
    },

    remove(cardNo) {
      const n = (this.entries[cardNo] ?? 0) - 1;
      if (n > 0) this.entries[cardNo] = n;
      else {
        delete this.entries[cardNo];
        delete this.arts[cardNo];
      }
      this.persist();
    },

    setArt(cardNo, pictureCardNo) {
      this.arts[cardNo] = pictureCardNo;
      this.persist();
    },

    rename(name) {
      this.name = name;
      this.persist();
    },

    clear() {
      this.$patch({ ...emptyDeck(), workNo: this.workNo });
      this.entries = {};
      this.arts = {};
      this.persist();
    },

    newDeck(workNo = null) {
      this.$patch({ ...emptyDeck(), workNo });
      this.entries = {};
      this.arts = {};
      this.persist();
    },

    saveDeck() {
      const now = new Date().toISOString();
      const id = this.id ?? (crypto.randomUUID?.() ?? String(Date.now()));
      const record = {
        id,
        name: this.name || '未命名牌組',
        workNo: this.workNo,
        entries: { ...this.entries },
        arts: { ...this.arts },
        published: this.published,
        total: this.total,
        updatedAt: now,
      };
      const i = this.saved.findIndex((d) => d.id === id);
      if (i >= 0) this.saved[i] = record; else this.saved.unshift(record);
      this.id = id;
      this.name = record.name;
      save(SAVED_KEY, this.saved);
      this.persist();
    },

    async openDeck(id) {
      const d = this.saved.find((x) => x.id === id);
      if (!d) return;
      await useCardsStore().ensureCards(Object.keys(d.entries));
      this.$patch({ id: d.id, name: d.name, workNo: d.workNo });
      this.entries = { ...d.entries };
      this.arts = { ...(d.arts ?? {}) };
      this.published = d.published ?? null;
      this.persist();
    },

    deleteDeck(id) {
      this.saved = this.saved.filter((d) => d.id !== id);
      if (this.id === id) this.id = null;
      save(SAVED_KEY, this.saved);
      this.persist();
    },

    /** Publish to DeckLog (001.md); each entry uses the chosen art's card number. */
    async publish({ title, memo, param1, param2 }) {
      const items = this.items.map(({ art, count }) => ({ cardNo: art.cardNo, count }));
      const name = title || this.name || '未命名牌組';
      const res = await publishDeck({ title: name, memo, param1, param2, items });
      this.published = { deckId: res.deck_id, id: res.id, title: name, code: this.code, at: new Date().toISOString() };
      const i = this.saved.findIndex((d) => d.id === this.id);
      if (i >= 0) {
        this.saved[i] = { ...this.saved[i], published: this.published };
        save(SAVED_KEY, this.saved);
      }
      this.persist();
      return this.published;
    },

    async importCode(code) {
      const { name, entries } = decodeDeck(code);
      const cards = useCardsStore();
      await cards.ensureCards(Object.keys(entries));
      // normalise alt-art card numbers to the card's reference cardNo, remember the art
      const norm = {};
      const arts = {};
      for (const [no, n] of Object.entries(entries)) {
        const card = cards.cardMap.get(no);
        const key = card?.cardNo ?? no;
        norm[key] = (norm[key] ?? 0) + n;
        if (card && no !== card.cardNo) arts[key] = no;
      }
      const first = Object.keys(norm)[0];
      this.$patch({ id: null, name, workNo: first ? workNoOf(first) : null });
      this.entries = norm;
      this.arts = arts;
      this.published = null;
      this.persist();
    },
  },
});
