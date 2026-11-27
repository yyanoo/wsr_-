<script setup>
import { onMounted, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useCardsStore, workNoOf } from '../stores/cards.js';
import { useDeckStore } from '../stores/deck.js';
import { useFiltersStore } from '../stores/filters.js';
import { useUiStore } from '../stores/ui.js';
import FilterPanel from '../components/FilterPanel.vue';
import CardGrid from '../components/CardGrid.vue';
import DeckPanel from '../components/DeckPanel.vue';

const cards = useCardsStore();
const deck = useDeckStore();
const filters = useFiltersStore();
const ui = useUiStore();
const route = useRoute();
const router = useRouter();

async function choose(workNo) {
  if (!workNo || workNo === cards.currentWork) return;
  filters.reset();
  try {
    await cards.selectWork(workNo);
  } catch (err) {
    ui.toast(err.message, 'danger');
  }
}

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

  const first = Object.keys(deck.entries)[0];
  const defaultWork = (cards.works.find((w) => w.neoStandard) ?? cards.works[0])?.workNo;
  const initial = cards.currentWork ?? deck.workNo ?? (first && workNoOf(first)) ?? defaultWork;
  if (initial) {
    cards.currentWork = null;
    await choose(initial);
  }
});

const scrollToDeck = () => document.getElementById('deck')?.scrollIntoView({ behavior: 'smooth' });

// keep the pool on the deck's work when another deck is opened
watch(() => deck.workNo, (w) => { if (w && w !== cards.currentWork) choose(w); });
</script>

<template>
  <div class="row g-3">
    <div class="col-lg-8 col-xxl-9">
      <div class="d-flex flex-wrap align-items-center gap-2 mb-3">
        <label for="work" class="fw-bold text-nowrap"><i class="bi bi-bookmark-star"></i> 作品</label>
        <select
          id="work" class="form-select w-auto" :value="cards.currentWork" :disabled="!cards.works.length"
          @change="choose($event.target.value)"
        >
          <option v-for="w in cards.works" :key="w.workNo" :value="w.workNo">
            {{ cards.workLabel(w.workNo) }}（{{ w.count }}）
          </option>
        </select>
        <span
          v-if="deck.workNo && cards.currentWork && deck.workNo !== cards.currentWork && deck.total"
          class="small text-warning-emphasis"
        >
          <i class="bi bi-exclamation-triangle"></i> 目前牌組為 {{ cards.workLabel(deck.workNo) }}
        </span>
      </div>

      <FilterPanel class="mb-3" />
      <CardGrid />
    </div>

    <div id="deck" class="col-lg-4 col-xxl-3">
      <DeckPanel />
    </div>
  </div>

  <!-- phones: deck panel is below the grid, so offer a jump button -->
  <a href="#deck" class="btn btn-danger rounded-pill shadow position-fixed bottom-0 end-0 m-3 d-lg-none" @click.prevent="scrollToDeck">
    <i class="bi bi-stack"></i> 牌組 {{ deck.total }}/50
  </a>
</template>
