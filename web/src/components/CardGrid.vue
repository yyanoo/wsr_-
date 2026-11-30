<script setup>
import { computed, ref, watch, nextTick, onMounted, onUnmounted } from 'vue';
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

// 無限滾動：使用 Intersection Observer 偵測哨兵元素
const sentinel = ref(null);
let observer;

onMounted(() => {
  observer = new IntersectionObserver(async (entries) => {
    const entry = entries[entries.length - 1];
    // 當哨兵元素進入視口時載入更多
    if (!entry.isIntersecting || visible.value.length >= filters.results.length) return;
    limit.value += PAGE;
    await nextTick();
    // 若載入後哨兵仍在視口內，IO 不會再觸發；重新 observe 以強制再檢查一次
    const el = sentinel.value;
    if (el) {
      observer.unobserve(el);
      observer.observe(el);
    }
  }, { rootMargin: '300px' });

  if (sentinel.value) observer.observe(sentinel.value);
});

// 哨兵有 v-if，會隨資料出現/消失而重建，需跟著重新綁定
watch(sentinel, (el, oldEl) => {
  if (!observer) return;
  if (oldEl) observer.unobserve(oldEl);
  if (el) observer.observe(el);
});

onUnmounted(() => {
  observer?.disconnect();
});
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

    <!-- 無限滾動哨兵元素 -->
    <div ref="sentinel" v-if="visible.length < filters.results.length" class="text-center mt-3 pb-3">
      <div class="spinner-border spinner-border-sm text-secondary" role="status"></div>
      <div class="small text-body-secondary mt-2">加載中…（{{ visible.length }} / {{ filters.results.length }}）</div>
    </div>
  </div>
</template>
