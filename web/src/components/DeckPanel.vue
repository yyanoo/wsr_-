<script setup>
import { computed, ref } from 'vue';
import { useCardsStore } from '../stores/cards.js';
import { useDeckStore } from '../stores/deck.js';
import { useUiStore } from '../stores/ui.js';
import { RULES } from '../utils/deckRules.js';
import { deckToText } from '../utils/deckCode.js';
import { TYPE_LABEL, COLOR_MAP } from '../utils/constants.js';
import DeckStats from './DeckStats.vue';
import PublishModal from './PublishModal.vue';
import { decklogViewUrl } from '../api/decklog.js';

defineProps({
  emptyMessage: { type: String, default: '點擊左側卡片加入牌組' },
});

const publishModal = ref(null);

const cards = useCardsStore();
const deck = useDeckStore();
const ui = useUiStore();
const tab = ref('list');

const groups = computed(() => {
  const out = [];
  for (const { key, label, test } of [
    ...[0, 1, 2, 3].map((lv) => ({ key: `lv${lv}`, label: `Lv${lv}`, test: (c) => c.type !== 'CX' && c.level === lv })),
    { key: 'cx', label: TYPE_LABEL.CX, test: (c) => c.type === 'CX' },
  ]) {
    const items = deck.items.filter((i) => test(i.card));
    if (items.length) out.push({ key, label, items, count: items.reduce((n, i) => n + i.count, 0) });
  }
  return out;
});

const progressClass = computed(() => (deck.total === RULES.deckSize ? 'bg-success' : deck.total > RULES.deckSize ? 'bg-danger' : 'bg-primary'));

function add(card, pictureCardNo = card.cardNo) {
  const err = deck.add(card, pictureCardNo);
  if (err) ui.toast(err, 'warning');
}
const versionCount = (versions, cardNo) => versions.find((v) => v.cardNo === cardNo)?.count ?? 0;
function increaseVersion(card, versions, pictureCardNo) {
  const from = versions.find((v) => v.cardNo === card.cardNo && v.cardNo !== pictureCardNo)
    ?? versions.find((v) => v.cardNo !== pictureCardNo);
  if (!from) throw new Error('牌組中沒有可切換的卡圖版本');
  deck.switchVersion(card, from.cardNo, pictureCardNo);
}
function save() {
  deck.saveDeck();
  ui.toast('牌組已儲存');
}
async function copy(text, msg) {
  try {
    await navigator.clipboard.writeText(text);
    ui.toast(msg);
  } catch {
    window.prompt('請手動複製：', text);
  }
}
const copyCode = () => copy(deck.code, '牌組代碼已複製');
const copyText = () => copy(deckToText(deck.name, deck.items), '牌組清單已複製');
const copyLink = () => copy(`${location.origin}${location.pathname}#/?deck=${deck.code}`, '分享連結已複製');
function clear() {
  if (deck.total && !confirm('確定清空目前牌組？')) return;
  deck.clear();
}
</script>

<template>
  <div class="card shadow-sm deck-panel d-flex flex-column">
    <div class="card-header bg-body">
      <div class="d-flex gap-2 align-items-center">
        <input
          :value="deck.name" class="form-control form-control-sm fw-bold" placeholder="牌組名稱"
          @input="deck.rename($event.target.value)"
        />
        <button class="btn btn-sm btn-primary text-nowrap" :disabled="!deck.total" @click="save">
          <i class="bi bi-save"></i> 儲存
        </button>
        <div class="dropdown">
          <button class="btn btn-sm btn-outline-secondary" data-bs-toggle="dropdown" aria-label="更多"><i class="bi bi-three-dots"></i></button>
          <ul class="dropdown-menu dropdown-menu-end">
            <li><button class="dropdown-item" :disabled="!deck.total" @click="publishModal.show()"><i class="bi bi-cloud-upload"></i> 發佈到 DeckLog</button></li>
            <li><hr class="dropdown-divider" /></li>
            <li><button class="dropdown-item" :disabled="!deck.total" @click="copyCode"><i class="bi bi-upc"></i> 複製牌組代碼</button></li>
            <li><button class="dropdown-item" :disabled="!deck.total" @click="copyLink"><i class="bi bi-link-45deg"></i> 複製分享連結</button></li>
            <li><button class="dropdown-item" :disabled="!deck.total" @click="copyText"><i class="bi bi-card-text"></i> 複製文字清單</button></li>
            <li><hr class="dropdown-divider" /></li>
            <li><button class="dropdown-item" @click="deck.newDeck(cards.currentWork)"><i class="bi bi-file-earmark-plus"></i> 新牌組</button></li>
            <li><button class="dropdown-item text-danger" :disabled="!deck.total" @click="clear"><i class="bi bi-trash"></i> 清空</button></li>
          </ul>
        </div>
      </div>

      <div class="d-flex align-items-center gap-2 mt-2">
        <div class="progress flex-grow-1" style="height: .5rem">
          <div class="progress-bar" :class="progressClass" :style="{ width: `${Math.min(100, (deck.total / RULES.deckSize) * 100)}%` }"></div>
        </div>
        <strong :class="{ 'text-success': deck.validation.ok }">{{ deck.total }}/{{ RULES.deckSize }}</strong>
        <i v-if="deck.validation.ok" class="bi bi-check-circle-fill text-success" title="符合組牌規則"></i>
      </div>

      <div v-if="deck.published" class="small mt-1">
        <i class="bi bi-cloud-check"></i> DeckLog
        <a :href="decklogViewUrl(deck.published.deckId)" target="_blank" rel="noopener" class="fw-bold font-monospace">{{ deck.published.deckId }}</a>
        <span v-if="deck.published.code !== deck.code" class="text-warning-emphasis">（已變更，需重新發佈）</span>
      </div>

      <ul class="nav nav-tabs card-header-tabs mt-2">
        <li class="nav-item"><button class="nav-link" :class="{ active: tab === 'list' }" @click="tab = 'list'">清單</button></li>
        <li class="nav-item"><button class="nav-link" :class="{ active: tab === 'stats' }" @click="tab = 'stats'">統計</button></li>
        <li class="nav-item">
          <button class="nav-link" :class="{ active: tab === 'check' }" @click="tab = 'check'">
            檢查
            <span v-if="deck.validation.errors.length" class="badge text-bg-danger">{{ deck.validation.errors.length }}</span>
            <span v-else-if="deck.validation.warnings.length" class="badge text-bg-warning">{{ deck.validation.warnings.length }}</span>
          </button>
        </li>
      </ul>
    </div>

    <div class="card-body">
      <template v-if="tab === 'list'">
        <div v-if="!deck.total" class="text-center text-body-secondary py-4">
          <i class="bi bi-inbox fs-2 d-block mb-2"></i>{{ emptyMessage }}
        </div>
        <div v-for="g in groups" :key="g.key" class="mb-3">
          <div class="d-flex justify-content-between small fw-bold text-body-secondary border-bottom mb-1">
            <span>{{ g.label }}</span><span>{{ g.count }}</span>
          </div>
          <div v-for="{ card, count, art, versions } in g.items" :key="card.cardNo" class="deck-row py-1">
            <div class="d-flex align-items-center gap-2">
              <img :src="art.url" :alt="card.name" loading="lazy" role="button" class="flex-shrink-0" @click="cards.showDetail(card)" />
              <div class="flex-grow-1 min-w-0">
                <div class="name text-truncate" role="button" :title="card.name" @click="cards.showDetail(card)">
                  <span class="color-dot me-1" :style="{ background: COLOR_MAP[card.color]?.hex }"></span>{{ card.name }}
                </div>
                <div class="small text-body-secondary">
                  {{ card.cardNo }}<template v-if="card.type === 'CH'">・{{ card.cost }}/{{ card.power }}</template>
                  <template v-if="card.type === 'EV'">・事件</template>
                </div>
              </div>
              <div class="btn-group btn-group-sm flex-shrink-0">
                <button class="btn btn-outline-secondary" aria-label="減少" @click="deck.remove(card.cardNo)"><i class="bi bi-dash"></i></button>
                <span class="btn btn-outline-secondary disabled fw-bold qty">{{ count }}</span>
                <button class="btn btn-outline-secondary" aria-label="增加" @click="add(card)"><i class="bi bi-plus"></i></button>
              </div>
            </div>
            <details v-if="card.pictures.length > 1" class="ms-5 mt-1 small">
              <summary class="text-body-secondary" role="button">稀有度／卡圖版本</summary>
              <div class="text-body-secondary mt-1">切換版本不改變總張數；「＋」優先轉換基本版本，其次轉換其他版本；「－」切回基本版本。</div>
              <div v-for="picture in card.pictures" :key="picture.cardNo" class="d-flex align-items-center gap-2 py-1">
                <div class="flex-grow-1 min-w-0">
                  <strong>{{ picture.rarity }}</strong>
                  <span class="text-body-secondary ms-1">{{ picture.cardNo }}</span>
                </div>
                <div class="btn-group btn-group-sm flex-shrink-0">
                  <button
                    class="btn btn-outline-secondary" :aria-label="`減少 ${picture.rarity} ${picture.cardNo}`"
                    :disabled="picture.cardNo === card.cardNo || !versionCount(versions, picture.cardNo)"
                    @click="deck.switchVersion(card, picture.cardNo, card.cardNo)"
                  ><i class="bi bi-dash"></i></button>
                  <span class="btn btn-outline-secondary disabled fw-bold qty">{{ versionCount(versions, picture.cardNo) }}</span>
                  <button
                    class="btn btn-outline-secondary" :aria-label="`增加 ${picture.rarity} ${picture.cardNo}`"
                    :disabled="versionCount(versions, picture.cardNo) === count"
                    @click="increaseVersion(card, versions, picture.cardNo)"
                  ><i class="bi bi-plus"></i></button>
                </div>
              </div>
            </details>
          </div>
        </div>
        <div v-if="deck.missing.length" class="alert alert-warning small py-2">
          有 {{ deck.missing.length }} 張卡找不到資料：{{ deck.missing.join('、') }}
        </div>
      </template>

      <DeckStats v-else-if="tab === 'stats'" />

      <template v-else>
        <div v-if="deck.validation.ok && !deck.validation.warnings.length" class="alert alert-success py-2 small">
          <i class="bi bi-check-circle"></i> 符合所有組牌規則
        </div>
        <ul class="list-unstyled small mb-2">
          <li v-for="e in deck.validation.errors" :key="e" class="text-danger mb-1"><i class="bi bi-x-circle"></i> {{ e }}</li>
          <li v-for="w in deck.validation.warnings" :key="w" class="text-warning-emphasis mb-1"><i class="bi bi-exclamation-triangle"></i> {{ w }}</li>
        </ul>
        <div class="small text-body-secondary border-top pt-2">
          規則（暫定，待對照官方規則書）：{{ RULES.deckSize }} 張、同名最多 {{ RULES.maxSameName }} 張、高潮最多 {{ RULES.maxClimax }} 張、單一作品
        </div>
      </template>
    </div>
  </div>
  <PublishModal ref="publishModal" />
</template>
