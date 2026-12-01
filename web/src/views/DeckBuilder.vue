<script setup>
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useCardsStore, workNoOf } from '../stores/cards.js';
import { useDeckStore } from '../stores/deck.js';
import { useFiltersStore } from '../stores/filters.js';
import { useUiStore } from '../stores/ui.js';
import FilterPanel from '../components/FilterPanel.vue';
import CardGrid from '../components/CardGrid.vue';
import DeckDrawer from '../components/DeckDrawer.vue';
import { RULES } from '../utils/deckRules.js';

const cards = useCardsStore();
const deck = useDeckStore();
const filters = useFiltersStore();
const ui = useUiStore();
const route = useRoute();
const router = useRouter();
const workSearch = ref('');
// OS00 / WSR are generic cards (RULES.commonWorks): still loaded, but not offered as a work to pick
const selectableWorks = computed(() => cards.works.filter((w) => !RULES.commonWorks.includes(w.workNo)));
const matchingWorks = computed(() => {
  const search = workSearch.value.trim();
  if (!search) return selectableWorks.value;
  const prefix = `OS${search}`.toUpperCase();
  return selectableWorks.value.filter((work) => work.workNo.toUpperCase().startsWith(prefix));
});
const currentWorkIsFiltered = computed(() => cards.currentWork
  && !matchingWorks.value.some((work) => work.workNo === cards.currentWork));

async function choose(workNo) {
  if (!workNo || workNo === cards.currentWork) return;
  filters.reset();
  try {
    await cards.selectWork(workNo);
  } catch (err) {
    ui.toast(err.message, 'danger');
  }
}

watch(workSearch, (value) => {
  const search = value.trim();
  if (!search) return;
  const workNo = `OS${search}`.toUpperCase();
  const work = selectableWorks.value.find((item) => item.workNo.toUpperCase() === workNo);
  if (work) choose(work.workNo);
});

onMounted(async () => {
  await router.isReady(); // route.query is empty until the first navigation resolves
  await cards.loadIndex();

  // shared link: #/?deck=CODE
  if (route.query.deck) {
    try {
      await deck.importCode(String(route.query.deck));
      ui.toast('已匯入分享的牌組');
    } catch (err) {
      ui.toast(err.message, 'danger');
    }
    router.replace({ query: {} });
  }

  const first = Object.keys(deck.entries).find((no) => !RULES.commonWorks.includes(workNoOf(no)));
  const defaultWork = (selectableWorks.value.find((w) => w.neoStandard) ?? selectableWorks.value[0])?.workNo;
  const initial = cards.currentWork ?? deck.workNo ?? (first && workNoOf(first)) ?? defaultWork;
  if (initial) {
    cards.currentWork = null;
    await choose(initial);
  }
});

// keep the pool on the deck's work when another deck is opened
watch(() => deck.workNo, (w) => { if (w && w !== cards.currentWork) choose(w); });
</script>

<template>
  <div>
    <div class="d-flex flex-wrap align-items-center gap-2 mb-3">
      <label for="work" class="fw-bold text-nowrap"><i class="bi bi-bookmark-star"></i> 作品</label>
      <div class="input-group work-search">
        <span class="input-group-text" aria-hidden="true">OS</span>
        <input v-model.trim="workSearch" type="search" inputmode="numeric" class="form-control" placeholder="01"
          aria-label="搜尋作品編號" aria-describedby="workSearchStatus" :disabled="!cards.works.length" />
      </div>
      <select id="work" :key="workSearch" class="form-select w-auto work-select" :value="cards.currentWork"
        :disabled="!matchingWorks.length" @change="choose($event.target.value)">
        <option v-if="currentWorkIsFiltered" :value="cards.currentWork" disabled>
          目前選擇：{{ cards.workLabel(cards.currentWork) }}
        </option>
        <option v-for="w in matchingWorks" :key="w.workNo" :value="w.workNo">
          {{ cards.workLabel(w.workNo) }}（{{ w.count }}）
        </option>
      </select>
      <span id="workSearchStatus" class="small text-body-secondary" role="status">
        <template v-if="cards.works.length && !matchingWorks.length">找不到符合的作品</template>
      </span>
      <span v-if="deck.workNo && cards.currentWork && deck.workNo !== cards.currentWork && deck.total"
        class="small text-warning-emphasis">
        <i class="bi bi-exclamation-triangle"></i> 目前牌組為 {{ cards.workLabel(deck.workNo) }}
      </span>
    </div>

    <FilterPanel class="mb-3" />
    <CardGrid />
  </div>

  <DeckDrawer button-class="btn btn-danger rounded-pill shadow position-fixed bottom-0 end-0 m-3">
    牌組 {{ deck.total }}/{{ RULES.deckSize }}
  </DeckDrawer>
</template>

<style scoped>
.work-search {
  width: 8rem;
}

.work-select {
  max-width: 100%;
}
</style>
