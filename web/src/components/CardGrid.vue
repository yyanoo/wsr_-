<script setup>
import { computed, ref, watch } from 'vue';
import { useCardsStore } from '../stores/cards.js';
import { useFiltersStore } from '../stores/filters.js';
import { useDeckStore } from '../stores/deck.js';
import { useUiStore } from '../stores/ui.js';
import CardItem from './CardItem.vue';

const PAGE = 60;
const cards = useCardsStore();
const filters = useFiltersStore();
const deck = useDeckStore();
const ui = useUiStore();

const limit = ref(PAGE);
watch(() => filters.results, () => { limit.value = PAGE; });
const visible = computed(() => filters.results.slice(0, limit.value));

function add(card) {
  const err = deck.add(card);
  if (err) ui.toast(err, 'warning');
}
</script>

<template>
  <div>
    <div class="d-flex align-items-center mb-2 small text-body-secondary">
      <span>{{ filters.results.length }} / {{ cards.pool.length }} 種卡</span>
      <span class="ms-auto d-none d-md-inline"><i class="bi bi-mouse"></i> 左鍵加入・右鍵移除</span>
    </div>

    <div v-if="cards.loading && !cards.pool.length" class="text-center py-5">
      <div class="spinner-border text-secondary" role="status"></div>
      <div class="mt-2 text-body-secondary">載入卡片中…</div>
    </div>

    <div v-else-if="!filters.results.length" class="text-center py-5 text-body-secondary">
      <i class="bi bi-search fs-2 d-block mb-2"></i>
      沒有符合條件的卡片
      <div><button class="btn btn-link btn-sm" @click="filters.reset()">清除篩選</button></div>
    </div>

    <div v-else class="card-grid">
      <CardItem
        v-for="card in visible" :key="card.cardNo"
        :card="card" :count="deck.countOf(card.cardNo)"
        @add="add" @remove="deck.remove(card.cardNo)" @info="cards.showDetail"
      />
    </div>

    <div v-if="visible.length < filters.results.length" class="text-center mt-3">
      <button class="btn btn-outline-secondary" @click="limit += PAGE">
        顯示更多（剩 {{ filters.results.length - visible.length }}）
      </button>
    </div>
  </div>
</template>
