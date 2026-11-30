<script setup>
import { onMounted } from 'vue';
import { useCardsStore } from './stores/cards.js';
import { useDeckStore } from './stores/deck.js';
import { useUiStore } from './stores/ui.js';
import CardModal from './components/CardModal.vue';

const cards = useCardsStore();
const deck = useDeckStore();
const ui = useUiStore();

ui.initializeTheme();

onMounted(async () => {
  await cards.loadIndex();
  // restore draft deck cards
  if (Object.keys(deck.entries).length) await cards.ensureCards(Object.keys(deck.entries));
});
</script>

<template>
  <nav class="navbar navbar-expand bg-body border-bottom sticky-top">
    <div class="container-fluid">
      <RouterLink class="navbar-brand fw-bold" to="/">
        <i class="bi bi-suit-spade-fill accent"></i> WSR <span class="d-none d-sm-inline">Deck Builder 測試開發中</span>
      </RouterLink>
      <ul class="navbar-nav me-auto">
        <li class="nav-item">
          <RouterLink class="nav-link" active-class="active" to="/" aria-label="組牌" exact>
            <i class="bi bi-grid-3x3-gap"></i> <span class="d-none d-sm-inline">組牌</span>
          </RouterLink>
        </li>
        <li class="nav-item">
          <RouterLink class="nav-link" active-class="active" to="/decks" aria-label="我的牌組">
            <i class="bi bi-collection"></i> <span class="d-none d-sm-inline">我的牌組</span>
            <span v-if="deck.saved.length" class="badge text-bg-secondary">{{ deck.saved.length }}</span>
          </RouterLink>
        </li>
        <li class="nav-item">
          <RouterLink class="nav-link" active-class="active" to="/blank" aria-label="測試頁面">
            <i class="bi bi-collection"></i> <span class="d-none d-sm-inline">測試頁面</span>
          </RouterLink>
        </li>
      </ul>
      <span v-if="cards.updatedAt" class="navbar-text small text-body-secondary d-none d-md-inline">
        資料更新：{{ cards.updatedAt.slice(0, 10) }}
      </span>
      <button
        type="button" class="btn btn-sm btn-outline-secondary ms-2"
        :aria-label="ui.theme === 'light' ? '切換至深色模式' : '切換至淺色模式'"
        :title="ui.theme === 'light' ? '切換至深色模式' : '切換至淺色模式'"
        @click="ui.toggleTheme()"
      >
        <i class="bi" :class="ui.theme === 'light' ? 'bi-moon-stars' : 'bi-sun'" aria-hidden="true"></i>
      </button>
    </div>
  </nav>

  <main class="container-fluid py-3">
    <div v-if="cards.error" class="alert alert-danger d-flex align-items-center gap-2">
      <i class="bi bi-exclamation-triangle"></i> {{ cards.error }}
    </div>
    <RouterView />
  </main>

  <CardModal />

  <div class="toast-stack d-flex flex-column gap-2">
    <div
      v-for="t in ui.toasts" :key="t.id"
      class="toast show align-items-center border-0" :class="`text-bg-${t.variant}`" role="status"
    >
      <div class="d-flex">
        <div class="toast-body">{{ t.message }}</div>
        <button type="button" class="btn-close btn-close-white me-2 m-auto" aria-label="關閉" @click="ui.dismiss(t.id)"></button>
      </div>
    </div>
  </div>
</template>
