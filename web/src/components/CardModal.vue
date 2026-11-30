<script setup>
import { computed, onMounted, ref, watch } from 'vue';
import { Modal } from 'bootstrap';
import { useCardsStore } from '../stores/cards.js';
import { useDeckStore } from '../stores/deck.js';
import { useUiStore } from '../stores/ui.js';
import { TYPE_LABEL, COLOR_MAP, triggerLabel } from '../utils/constants.js';

const cards = useCardsStore();
const deck = useDeckStore();
const ui = useUiStore();

const el = ref(null);
let modal;
const picIndex = ref(0);

const card = computed(() => cards.detailCard);
const pic = computed(() => card.value?.pictures[picIndex.value] ?? card.value?.pictures[0]);
const count = computed(() => (card.value ? deck.countOf(card.value.cardNo) : 0));

onMounted(() => {
  modal = new Modal(el.value);
  el.value.addEventListener('hidden.bs.modal', () => { cards.detailCard = null; });
});

watch(card, (c) => {
  if (!c) return;
  const chosen = deck.items.find((item) => item.card.cardNo === c.cardNo)?.versions[0]?.cardNo;
  picIndex.value = Math.max(0, c.pictures.findIndex((p) => p.cardNo === chosen));
  modal?.show();
});

function add() {
  const err = deck.add(card.value);
  if (err) ui.toast(err, 'warning');
}
function useArt() {
  deck.setArt(card.value.cardNo, pic.value.cardNo);
  ui.toast(`牌組中的此卡全部使用 ${pic.value.rarity} 版本`);
}

const rows = computed(() => {
  const c = card.value;
  if (!c) return [];
  return [
    ['種類', TYPE_LABEL[c.type] ?? c.type],
    ['等級', c.level ?? '-'],
    ['費用', c.cost ?? '-'],
    ['攻擊力', c.power ?? '-'],
    ['魂', c.soul || '-'],
    ['觸發', c.trigger.length ? c.trigger.map(triggerLabel).join('・') : '-'],
    ['特徵', c.traits.join('・') || '-'],
    ['使用可能日', c.releaseDate ?? '-'],
  ];
});
</script>

<template>
  <div ref="el" class="modal fade" tabindex="-1" aria-hidden="true">
    <div class="modal-dialog modal-lg modal-dialog-centered modal-dialog-scrollable">
      <div v-if="card" class="modal-content">
        <div class="modal-header">
          <div>
            <h5 class="modal-title mb-0">
              <span class="color-dot me-1" :style="{ background: COLOR_MAP[card.color]?.hex }"></span>
              {{ card.name }}
            </h5>
            <div class="small text-body-secondary">{{ card.kana }}・{{ card.cardNo }}</div>
          </div>
          <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="關閉"></button>
        </div>
        <div class="modal-body">
          <div class="row g-3">
            <div class="col-md-5">
              <img :src="pic.url" :alt="card.name" class="img-fluid rounded shadow-sm w-100" />
              <div v-if="card.pictures.length > 1" class="d-flex flex-wrap gap-1 mt-2">
                <button
                  v-for="(p, i) in card.pictures" :key="p.cardNo"
                  class="btn btn-sm" :class="i === picIndex ? 'btn-dark' : 'btn-outline-secondary'"
                  :title="p.cardNo" @click="picIndex = i"
                >
                  {{ p.rarity }}<span v-if="deck.items.find((item) => item.card.cardNo === card.cardNo)?.versions.some((v) => v.cardNo === p.cardNo)"> ★</span>
                </button>
              </div>
              <div class="small text-body-secondary mt-1">
                {{ pic.cardNo }}・<a :href="pic.page" target="_blank" rel="noopener">官方頁面 <i class="bi bi-box-arrow-up-right"></i></a>
              </div>
            </div>
            <div class="col-md-7">
              <table class="table table-sm mb-3">
                <tbody>
                  <tr v-for="[k, v] in rows" :key="k"><th class="text-nowrap text-body-secondary fw-normal" style="width: 7rem">{{ k }}</th><td>{{ v }}</td></tr>
                </tbody>
              </table>
              <div v-if="card.text" class="card-text-ja p-2 bg-body-tertiary rounded mb-2">{{ card.text }}</div>
              <div v-if="card.flavor" class="small fst-italic text-body-secondary">{{ card.flavor }}</div>
            </div>
          </div>
        </div>
        <div class="modal-footer">
          <button v-if="card.pictures.length > 1 && count" class="btn btn-outline-secondary me-auto" @click="useArt">
            <i class="bi bi-image"></i> 此卡全部使用此版本
          </button>
          <div class="btn-group">
            <button class="btn btn-outline-danger" :disabled="!count" @click="deck.remove(card.cardNo)"><i class="bi bi-dash-lg"></i></button>
            <span class="btn btn-outline-secondary disabled" style="min-width: 5rem">牌組 {{ count }}</span>
            <button class="btn btn-danger" @click="add"><i class="bi bi-plus-lg"></i></button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
