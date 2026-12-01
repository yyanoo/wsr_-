import { defineStore } from 'pinia';
import { useCardsStore, workNoOf } from './cards.js';
import { RULES, restrictionOf, validateDeck } from '../utils/deckRules.js';
import { artEntries, encodeDeck, decodeDeck } from '../utils/deckCode.js';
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
  state: () => {
    const draft = { ...emptyDeck(), ...load(DRAFT_KEY, {}) };
    if (!Object.values(draft.entries).some((count) => count > 0)) draft.workNo = null;
    return {
      ...draft,
      saved: load(SAVED_KEY, []), // [{ id, name, workNo, entries, arts, updatedAt }]
    };
  },

  getters: {
    /** [{ card, count, art, versions }] sorted by type, level, cardNo */
    items(state) {
      const map = useCardsStore().cardMap;
      return Object.entries(state.entries)
        .map(([no, count]) => {
          const card = map.get(no);
          if (!card) return null;
          const versions = artEntries(no, count, state.arts[no]);
          const art = card.pictures.find((p) => p.cardNo === versions[0]?.cardNo) ?? card.pictures[0];
          return { card, count, art, versions };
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
      return encodeDeck({ name: state.name, entries: state.entries, arts: state.arts });
    },
  },

  actions: {
    persist() {
      const { id, name, workNo, entries, arts, published } = this;
      save(DRAFT_KEY, { id, name, workNo, entries, arts, published });
    },

    /** @returns {string|null} error message when the card cannot be added */
    add(card, pictureCardNo = card.cardNo) {
      if (!card.pictures.some((p) => p.cardNo === pictureCardNo)) throw new Error('找不到指定的卡圖版本');
      if (this.total >= RULES.deckSize) return `牌組已達 ${RULES.deckSize} 張`;
      if ((this.nameCount.get(card.name) ?? 0) >= RULES.maxSameName) return `同名卡最多 ${RULES.maxSameName} 張`;
      if (card.type === 'CX' && this.stats.types.CX >= RULES.maxClimax) return `高潮卡最多 ${RULES.maxClimax} 張`;
      const restriction = restrictionOf(card);
      if (restriction?.max === 0) return `「${card.name}」為禁止卡`;
      if (restriction) {
        const used = this.items
          .filter((i) => restrictionOf(i.card)?.key === restriction.key)
          .reduce((n, i) => n + i.count, 0);
        if (used >= restriction.max) return `「${card.name}」為限制卡，最多 ${restriction.max} 張`;
      }
      const wasEmpty = this.total === 0;
      const versions = artEntries(card.cardNo, this.entries[card.cardNo] ?? 0, this.arts[card.cardNo]);
      const version = versions.find((v) => v.cardNo === pictureCardNo);
      if (version) version.count++;
      else versions.push({ cardNo: pictureCardNo, count: 1 });
      this.entries[card.cardNo] = (this.entries[card.cardNo] ?? 0) + 1;
      this.setVersions(card.cardNo, versions);
      if ((wasEmpty || !this.workNo) && !RULES.commonWorks.includes(card.workNo)) this.workNo = card.workNo;
      this.persist();
      return null;
    },

    remove(cardNo, pictureCardNo = null) {
      const current = this.entries[cardNo] ?? 0;
      if (!current) return;
      const versions = artEntries(cardNo, current, this.arts[cardNo]);
      const version = pictureCardNo
        ? versions.find((v) => v.cardNo === pictureCardNo)
        : versions.find((v) => v.cardNo === cardNo) ?? versions[versions.length - 1];
      if (!version) throw new Error('牌組中沒有指定的卡圖版本');
      version.count--;
      const n = current - 1;
      if (n > 0) this.entries[cardNo] = n;
      else {
        delete this.entries[cardNo];
      }
      this.setVersions(cardNo, versions);
      if (this.total === 0) this.workNo = null;
      this.persist();
    },

    setVersions(cardNo, versions) {
      const alternatives = Object.fromEntries(versions.filter((v) => v.cardNo !== cardNo && v.count > 0).map((v) => [v.cardNo, v.count]));
      if (Object.keys(alternatives).length) this.arts[cardNo] = alternatives;
      else delete this.arts[cardNo];
    },

    switchVersion(card, fromCardNo, toCardNo) {
      if (fromCardNo === toCardNo || !card.pictures.some((p) => p.cardNo === fromCardNo)
        || !card.pictures.some((p) => p.cardNo === toCardNo)) {
        throw new Error('無效的卡圖版本');
      }
      const versions = artEntries(card.cardNo, this.entries[card.cardNo] ?? 0, this.arts[card.cardNo]);
      const from = versions.find((v) => v.cardNo === fromCardNo && v.count > 0);
      if (!from) throw new Error('牌組中沒有可切換的卡圖版本');
      from.count--;
      const to = versions.find((v) => v.cardNo === toCardNo);
      if (to) to.count++;
      else versions.push({ cardNo: toCardNo, count: 1 });
      this.setVersions(card.cardNo, versions);
      this.persist();
    },

    setArt(cardNo, pictureCardNo) {
      const count = this.entries[cardNo] ?? 0;
      this.setVersions(cardNo, [{ cardNo: pictureCardNo, count }]);
      this.persist();
    },

    rename(name) {
      this.name = name;
      this.persist();
    },

    clear() {
      this.$patch(emptyDeck());
      this.entries = {};
      this.arts = {};
      this.persist();
    },

    newDeck() {
      this.$patch(emptyDeck());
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
      const hasCards = Object.values(d.entries).some((count) => count > 0);
      this.$patch({ id: d.id, name: d.name, workNo: hasCards ? d.workNo : null });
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

    /** Publish each selected version with its own card number and quantity. */
    async publish({ title, memo, param1, param2 }) {
      const items = this.items.flatMap(({ versions }) => versions);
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
        if (card && no !== card.cardNo) {
          if (!arts[key]) arts[key] = {};
          arts[key][no] = (arts[key][no] ?? 0) + n;
        }
      }
      // the deck's work is its first non-generic card (OS00 / WSR fit any deck)
      const first = Object.keys(norm).find((no) => !RULES.commonWorks.includes(workNoOf(no)));
      this.$patch({ id: null, name, workNo: first ? workNoOf(first) : null });
      this.entries = norm;
      this.arts = arts;
      this.published = null;
      this.persist();
    },
  },
});
