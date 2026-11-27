<script setup>
import { ref } from 'vue';
import { useRouter } from 'vue-router';
import { useCardsStore } from '../stores/cards.js';
import { useDeckStore } from '../stores/deck.js';
import { useUiStore } from '../stores/ui.js';
import { encodeDeck } from '../utils/deckCode.js';
import { RULES } from '../utils/deckRules.js';
import { decklogViewUrl } from '../api/decklog.js';

const cards = useCardsStore();
const deck = useDeckStore();
const ui = useUiStore();
const router = useRouter();
const code = ref('');

async function open(id) {
  await deck.openDeck(id);
  router.push('/');
}
function remove(d) {
  if (confirm(`確定刪除「${d.name}」？`)) {
    deck.deleteDeck(d.id);
    ui.toast('已刪除');
  }
}
async function copyCode(d) {
  const text = encodeDeck(d);
  try {
    await navigator.clipboard.writeText(text);
    ui.toast('牌組代碼已複製');
  } catch {
    window.prompt('請手動複製：', text);
  }
}
async function importCode() {
  try {
    await deck.importCode(code.value);
    code.value = '';
    ui.toast('已匯入牌組');
    router.push('/');
  } catch (err) {
    ui.toast(err.message, 'danger');
  }
}
const total = (d) => d.total ?? Object.values(d.entries).reduce((n, c) => n + c, 0);
</script>

<template>
  <div class="row g-3">
    <div class="col-lg-8">
      <div class="d-flex align-items-center mb-3">
        <h4 class="mb-0">我的牌組</h4>
        <button class="btn btn-primary btn-sm ms-auto" @click="deck.newDeck(cards.currentWork); router.push('/')">
          <i class="bi bi-plus-lg"></i> 新牌組
        </button>
      </div>

      <div v-if="!deck.saved.length" class="card card-body text-center text-body-secondary py-5">
        <i class="bi bi-collection fs-1 d-block mb-2"></i>
        還沒有儲存的牌組，在組牌畫面按「儲存」即可保存在此瀏覽器。
      </div>

      <div class="row row-cols-1 row-cols-md-2 g-3">
        <div v-for="d in deck.saved" :key="d.id" class="col">
          <div class="card h-100 shadow-sm" :class="{ 'border-primary': d.id === deck.id }">
            <div class="card-body">
              <h5 class="card-title text-truncate mb-1">{{ d.name }}</h5>
              <div class="small text-body-secondary mb-2">
                {{ d.workNo ? cards.workLabel(d.workNo) : '—' }}・更新 {{ d.updatedAt.slice(0, 10) }}
              </div>
              <span class="badge" :class="total(d) === RULES.deckSize ? 'text-bg-success' : 'text-bg-secondary'">
                {{ total(d) }} / {{ RULES.deckSize }} 張
              </span>
              <span v-if="d.id === deck.id" class="badge text-bg-primary ms-1">編輯中</span>
              <a
                v-if="d.published" :href="decklogViewUrl(d.published.deckId)" target="_blank" rel="noopener"
                class="badge text-bg-info text-decoration-none ms-1" title="DeckLog 牌組 ID"
              ><i class="bi bi-cloud-check"></i> {{ d.published.deckId }}</a>
            </div>
            <div class="card-footer bg-body d-flex gap-2">
              <button class="btn btn-sm btn-primary" @click="open(d.id)"><i class="bi bi-pencil"></i> 開啟</button>
              <button class="btn btn-sm btn-outline-secondary" @click="copyCode(d)"><i class="bi bi-upc"></i> 代碼</button>
              <button class="btn btn-sm btn-outline-danger ms-auto" aria-label="刪除" @click="remove(d)"><i class="bi bi-trash"></i></button>
            </div>
          </div>
        </div>
      </div>
    </div>

    <div class="col-lg-4">
      <div class="card shadow-sm">
        <div class="card-header bg-body fw-bold"><i class="bi bi-box-arrow-in-down"></i> 匯入牌組代碼</div>
        <div class="card-body">
          <textarea v-model="code" class="form-control mb-2" rows="4" placeholder="貼上牌組代碼…"></textarea>
          <button class="btn btn-primary w-100" :disabled="!code.trim()" @click="importCode">匯入並開啟</button>
          <div class="form-text">匯入會取代目前編輯中的牌組（已儲存的牌組不受影響）。</div>
        </div>
      </div>
    </div>
  </div>
</template>
