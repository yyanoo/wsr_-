<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { Modal } from 'bootstrap';
import { useCardsStore } from '../stores/cards.js';
import { useDeckStore } from '../stores/deck.js';
import { useUiStore } from '../stores/ui.js';
import { decklogViewUrl } from '../api/decklog.js';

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

const outdated = computed(() => deck.published && deck.published.code !== deck.code);

onMounted(() => { modal = new Modal(el.value); });

function show() {
  const p = loadParams()[deck.workNo] ?? {};
  Object.assign(form, { title: deck.name, memo: '', param1: p.param1 ?? 'N', param2: p.param2 ?? '' });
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
                <div class="col">
                  <label class="form-label" for="plP1">deck_param1</label>
                  <input id="plP1" v-model="form.param1" class="form-control" placeholder="N" />
                </div>
                <div class="col">
                  <label class="form-label" for="plP2">deck_param2</label>
                  <input id="plP2" v-model="form.param2" class="form-control" placeholder="例：26" />
                </div>
              </div>
              <div class="form-text mb-3">
                依 001.md：param1「N」為標準，param2 為版本／作品代碼。會依作品（{{ cards.workLabel(deck.workNo) }}）記住上次輸入的值。
              </div>

              <div class="small text-body-secondary">
                共 {{ deck.items.length }} 種 {{ deck.total }} 張；有指定卡圖的卡會以該版本卡號送出。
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
