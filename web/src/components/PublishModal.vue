<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { Modal } from 'bootstrap';
import { useCardsStore } from '../stores/cards.js';
import { useDeckStore } from '../stores/deck.js';
import { useUiStore } from '../stores/ui.js';
import { decklogViewUrl } from '../api/decklog.js';
import { getDecklogTitles } from '../api/cards.js';

const cards = useCardsStore();
const deck = useDeckStore();
const ui = useUiStore();

// deck_param1 / deck_param2 are remembered per work (param2 differs between works)
const PARAMS_KEY = 'wsr.decklog.params';
const loadParams = () => { try { return JSON.parse(localStorage.getItem(PARAMS_KEY)) ?? {}; } catch { return {}; } };
const saveParams = (all) => { try { localStorage.setItem(PARAMS_KEY, JSON.stringify(all)); } catch { /* ignore */ } };

const el = ref(null);
let modal;
const form = reactive({ title: '', memo: '', param1: 'N', param2: '' });
const busy = ref(false);
const error = ref('');
const result = ref(null);

const PARAM1_OPTIONS = [
  { value: 'N', label: 'Neo Standard' },
  { value: 'T', label: 'Title' },
  { value: 'O', label: 'Other' },
];

const outdated = computed(() => deck.published && deck.published.code !== deck.code);

// DeckLog title list (decklog.json from the scraper): deck_param2 = title id
const decklog = ref({ titles: [], byWork: {} });
const autoParam2 = computed(() => {
  // 只在 param1 為 N 或 T 時自動帶入；O (Other) 時不自動帶入
  if (form.param1 === 'O') return null;
  return decklog.value.byWork?.[deck.workNo];
});
const param2Known = computed(() => decklog.value.titles.some((t) => String(t.id) === String(form.param2)));

// 當 param1 改變時，自動更新 param2
const updateParam2ForType = () => {
  const workId = decklog.value.byWork?.[deck.workNo];
  if (form.param1 !== 'O' && workId) {
    form.param2 = String(workId);
  }
};

onMounted(() => { modal = new Modal(el.value); });

async function show() {
  try {
    decklog.value = await getDecklogTitles();
  } catch {
    /* decklog.json missing: fall back to manual input */
  }
  const p = loadParams()[deck.workNo] ?? {};
  // 根據 workNo 從 byWork 映射中查找對應的 ID
  const workId = decklog.value.byWork?.[deck.workNo];
  // 若 param1 是 N 或 T，使用對應的作品 ID；若是 O 則使用記憶的值
  const param2 = form.param1 !== 'O' ? (workId ?? '') : (p.param2 ?? '');
  Object.assign(form, { title: deck.name, memo: '', param1: p.param1 ?? 'N', param2: String(param2) });
  error.value = '';
  result.value = deck.published && !outdated.value ? deck.published : null;
  modal.show();
}
defineExpose({ show });

async function submit() {
  if (!form.title.trim()) { error.value = '請輸入牌組名稱'; return; }
  busy.value = true;
  error.value = '';
  try {
    const all = loadParams();
    all[deck.workNo] = { param1: form.param1, param2: form.param2 };
    saveParams(all);
    result.value = await deck.publish({ ...form, title: form.title.trim() });
    ui.toast(`已發佈到 DeckLog：${result.value.deckId}`);
  } catch (err) {
    error.value = err.message;
  } finally {
    busy.value = false;
  }
}

async function copyId() {
  try {
    await navigator.clipboard.writeText(result.value.deckId);
    ui.toast('牌組 ID 已複製');
  } catch {
    window.prompt('請手動複製：', result.value.deckId);
  }
}
</script>

<template>
  <Teleport to="body">
    <div ref="el" class="modal fade" tabindex="-1" aria-labelledby="publishTitle" aria-hidden="true">
      <div class="modal-dialog modal-dialog-centered">
        <div class="modal-content">
          <div class="modal-header">
            <h5 id="publishTitle" class="modal-title"><i class="bi bi-cloud-upload"></i> 發佈到 DeckLog</h5>
            <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="關閉"></button>
          </div>

          <!-- published -->
          <div v-if="result" class="modal-body text-center">
            <div class="text-success mb-2"><i class="bi bi-check-circle-fill fs-1"></i></div>
            <div class="text-body-secondary small">牌組 ID</div>
            <div class="display-6 fw-bold font-monospace user-select-all my-1">{{ result.deckId }}</div>
            <div class="small text-body-secondary mb-3">
              {{ result.title }}・{{ new Date(result.at).toLocaleString() }}
            </div>
            <div class="d-flex justify-content-center gap-2">
              <button class="btn btn-outline-secondary" @click="copyId"><i class="bi bi-clipboard"></i> 複製 ID</button>
              <a class="btn btn-primary" :href="decklogViewUrl(result.deckId)" target="_blank" rel="noopener">
                <i class="bi bi-box-arrow-up-right"></i> 在 DeckLog 開啟
              </a>
            </div>
            <button class="btn btn-link btn-sm mt-3" @click="result = null">重新發佈</button>
          </div>

          <!-- form -->
          <form v-else @submit.prevent="submit">
            <div class="modal-body">
              <div v-if="outdated" class="alert alert-info small py-2">
                <i class="bi bi-info-circle"></i> 牌組在上次發佈（{{ deck.published.deckId }}）後有變更，發佈後會產生新的 ID。
              </div>
              <div v-if="!deck.validation.ok" class="alert alert-warning small py-2">
                <i class="bi bi-exclamation-triangle"></i> 牌組尚未符合組牌規則：{{ deck.validation.errors.join('、') }}
              </div>

              <div class="mb-3">
                <label class="form-label" for="plTitle">牌組名稱</label>
                <input id="plTitle" v-model="form.title" class="form-control" maxlength="100" required />
              </div>
              <div class="mb-3">
                <label class="form-label" for="plMemo">備註</label>
                <textarea id="plMemo" v-model="form.memo" class="form-control" rows="2"></textarea>
              </div>
              <div class="row g-2 mb-2">
                <div class="col-5">
                  <label class="form-label" for="plP1">deck_param1</label>
                  <select id="plP1" v-model="form.param1" class="form-select" @change="updateParam2ForType">
                    <option v-for="opt in PARAM1_OPTIONS" :key="opt.value" :value="opt.value">
                      {{ opt.value }} - {{ opt.label }}
                    </option>
                  </select>
                </div>
                <div class="col-7">
                  <label class="form-label" for="plP2">deck_param2</label>
                  <!-- N 或 T 時禁用不可編輯；O 時可自由輸入 -->
                  <input id="plP2" v-model="form.param2" class="form-control" :disabled="form.param1 !== 'O'" :placeholder="form.param1 === 'O' ? '自訂內容' : '自動帶入'" />
                </div>
              </div>
              <div class="form-text mb-3">
                <div><strong>deck_param1</strong>：N = Neo Standard、T = Title、O = Other</div>
                <template v-if="form.param1 === 'O'">
                  <div class="text-info">ℹ 已切換至自訂模式，param2 可自由輸入</div>
                </template>
                <template v-else>
                  <div><strong>deck_param2</strong>：DeckLog 作品編號</div>
                  <template v-if="autoParam2">
                    <div class="text-success">✓ 自動識別為 {{ autoParam2 }}（{{ cards.workLabel(deck.workNo) }}）</div>
                  </template>
                  <template v-else>
                    <div class="text-warning">⚠ 找不到 {{ cards.workLabel(deck.workNo) }} 對應編號，請手動選擇</div>
                  </template>
                </template>
              </div>
              <div v-if="autoParam2 && String(autoParam2) !== String(form.param2)" class="alert alert-warning small py-2">
                <i class="bi bi-exclamation-triangle"></i> 選擇的作品與牌組作品（{{ deck.workNo }} → {{ autoParam2 }}）不同。
              </div>

              <div class="small text-body-secondary">
                共 {{ deck.items.length }} 種 {{ deck.total }} 張；各版本會依選擇的數量與卡號送出。
              </div>
              <div v-if="error" class="alert alert-danger small py-2 mt-3 mb-0">
                <i class="bi bi-x-circle"></i> {{ error }}
              </div>
            </div>
            <div class="modal-footer">
              <button type="button" class="btn btn-outline-secondary" data-bs-dismiss="modal">取消</button>
              <button type="submit" class="btn btn-primary" :disabled="busy || !deck.total">
                <span v-if="busy" class="spinner-border spinner-border-sm"></span>
                <i v-else class="bi bi-cloud-upload"></i> 發佈
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  </Teleport>
</template>
