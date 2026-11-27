import { defineStore } from 'pinia';
import { useCardsStore } from './cards.js';

const initial = () => ({
  keyword: '',
  types: [],
  colors: [],
  levels: [],
  costs: [],
  triggers: [],
  traits: [],
  hasTrigger: false,
  sort: 'no',
  sortDesc: false,
});

const sorters = {
  no: (a, b) => a.cardNo.localeCompare(b.cardNo, 'en', { numeric: true }),
  level: (a, b) => (a.level ?? 99) - (b.level ?? 99) || (a.cost ?? 0) - (b.cost ?? 0),
  power: (a, b) => (a.power ?? -1) - (b.power ?? -1),
  cost: (a, b) => (a.cost ?? 99) - (b.cost ?? 99),
  name: (a, b) => a.name.localeCompare(b.name, 'ja'),
};

export const useFiltersStore = defineStore('filters', {
  state: initial,

  getters: {
    activeCount(state) {
      return ['types', 'colors', 'levels', 'costs', 'triggers', 'traits'].reduce((n, k) => n + state[k].length, 0)
        + (state.keyword ? 1 : 0) + (state.hasTrigger ? 1 : 0);
    },

    results(state) {
      const cards = useCardsStore().pool;
      const kw = state.keyword.trim().toLowerCase();
      const list = cards.filter((c) => {
        if (state.types.length && !state.types.includes(c.type)) return false;
        if (state.colors.length && !state.colors.includes(c.color)) return false;
        if (state.levels.length && !state.levels.includes(c.level)) return false;
        if (state.costs.length && !state.costs.includes(c.cost)) return false;
        if (state.hasTrigger && !c.trigger.length) return false;
        if (state.triggers.length && !state.triggers.some((t) => c.trigger.includes(t))) return false;
        if (state.traits.length && !state.traits.every((t) => c.traits.includes(t))) return false;
        if (kw) {
          const hay = `${c.name} ${c.kana} ${c.cardNo} ${c.text} ${c.traits.join(' ')}`.toLowerCase();
          if (!kw.split(/\s+/).every((w) => hay.includes(w))) return false;
        }
        return true;
      });
      const sorter = sorters[state.sort] ?? sorters.no;
      list.sort((a, b) => sorter(a, b) || sorters.no(a, b));
      if (state.sortDesc) list.reverse();
      return list;
    },
  },

  actions: {
    toggle(key, value) {
      const arr = this[key];
      const i = arr.indexOf(value);
      if (i >= 0) arr.splice(i, 1); else arr.push(value);
    },
    reset() {
      const { sort, sortDesc } = this;
      this.$patch({ ...initial(), sort, sortDesc });
    },
  },
});
