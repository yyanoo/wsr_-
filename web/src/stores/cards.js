import { defineStore } from 'pinia';
import { getIndex, getWorkCards } from '../api/cards.js';

export const workNoOf = (cardNo) => cardNo.split('/')[0];

export const useCardsStore = defineStore('cards', {
  state: () => ({
    updatedAt: null,
    works: [],            // [{ workNo, neoStandard, count, pictures, expansions, file }]
    cardsByWork: {},      // { OS11: Card[] }
    currentWork: null,    // selected OS for the card pool
    loading: false,
    error: null,
    detailCard: null,     // card shown in the detail modal
  }),

  getters: {
    workLabel: (state) => (workNo) => {
      const w = state.works.find((x) => x.workNo === workNo);
      return w?.neoStandard ? `${workNo} ${w.neoStandard}` : workNo;
    },
    /** Every loaded card, indexed by its cardNo AND every picture's cardNo. */
    cardMap(state) {
      const map = new Map();
      for (const list of Object.values(state.cardsByWork)) {
        for (const card of list) {
          map.set(card.cardNo, card);
          for (const p of card.pictures) if (!map.has(p.cardNo)) map.set(p.cardNo, card);
        }
      }
      return map;
    },
    pool: (state) => state.cardsByWork[state.currentWork] ?? [],
    traits() {
      const set = new Set();
      this.pool.forEach((c) => c.traits.forEach((t) => set.add(t)));
      return [...set].sort((a, b) => a.localeCompare(b, 'ja'));
    },
  },

  actions: {
    async loadIndex() {
      if (this.works.length) return;
      this.loading = true;
      this.error = null;
      try {
        const index = await getIndex();
        this.updatedAt = index.updatedAt;
        this.works = index.works ?? [];
      } catch (err) {
        this.error = err.message;
      } finally {
        this.loading = false;
      }
    },

    async loadWork(workNo) {
      if (this.cardsByWork[workNo]) return this.cardsByWork[workNo];
      await this.loadIndex();
      const work = this.works.find((w) => w.workNo === workNo);
      if (!work) throw new Error(`找不到作品 ${workNo}`);
      this.loading = true;
      this.error = null;
      try {
        const cards = await getWorkCards(work);
        this.cardsByWork[workNo] = cards;
        return cards;
      } catch (err) {
        this.error = err.message;
        throw err;
      } finally {
        this.loading = false;
      }
    },

    async selectWork(workNo) {
      const previous = this.currentWork;
      this.currentWork = workNo;
      try {
        if (workNo) await this.loadWork(workNo);
      } catch (err) {
        this.currentWork = previous; // don't leave the picker on a work that failed to load
        throw err;
      }
    },

    /** Make sure every work referenced by these card numbers is loaded. */
    async ensureCards(cardNos) {
      const works = [...new Set(cardNos.map(workNoOf))];
      await Promise.all(works.map((w) => this.loadWork(w).catch(() => null)));
    },

    showDetail(card) {
      this.detailCard = card;
    },
  },
});
