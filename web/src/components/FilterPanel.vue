<script setup>
import { computed, ref } from 'vue';
import { useCardsStore } from '../stores/cards.js';
import { useFiltersStore } from '../stores/filters.js';
import { TYPES, COLORS, LEVELS, SORTS, triggerLabel } from '../utils/constants.js';

const cards = useCardsStore();
const f = useFiltersStore();

const costs = computed(() => [...new Set(cards.pool.map((c) => c.cost).filter((c) => c != null))].sort((a, b) => a - b));
const triggers = computed(() => [...new Set(cards.pool.flatMap((c) => c.trigger))].sort());

// filters start expanded on desktop, collapsed on phones
const expanded = ref(window.matchMedia('(min-width: 768px)').matches);

const chip = (key, value) => (f[key].includes(value) ? 'btn-dark' : 'btn-outline-secondary');
</script>

<template>
  <div class="card shadow-sm">
    <div class="card-body p-2 p-md-3">
      <div class="row g-2 align-items-center">
        <div class="col-12 col-md">
          <div class="input-group">
            <span class="input-group-text"><i class="bi bi-search"></i></span>
            <input
              v-model="f.keyword" type="search" class="form-control"
              placeholder="卡名、讀音、卡號、能力文字、特徵…"
            />
          </div>
        </div>
        <div class="col-auto">
          <div class="input-group">
            <select v-model="f.sort" class="form-select" aria-label="排序">
              <option v-for="s in SORTS" :key="s.value" :value="s.value">{{ s.label }}</option>
            </select>
            <button class="btn btn-outline-secondary" :title="f.sortDesc ? '遞減' : '遞增'" @click="f.sortDesc = !f.sortDesc">
              <i class="bi" :class="f.sortDesc ? 'bi-sort-down' : 'bi-sort-up'"></i>
            </button>
          </div>
        </div>
        <div class="col-auto">
          <button
            class="btn btn-outline-secondary" data-bs-toggle="collapse" data-bs-target="#filterMore"
            :aria-expanded="expanded" aria-controls="filterMore"
          >
            <i class="bi bi-funnel"></i> 篩選
            <span v-if="f.activeCount" class="badge text-bg-danger">{{ f.activeCount }}</span>
          </button>
        </div>
      </div>

      <div id="filterMore" class="collapse" :class="{ show: expanded }">
        <div class="d-flex flex-wrap gap-3 mt-3">
          <div>
            <div class="small text-body-secondary mb-1">種類</div>
            <div class="d-flex gap-1">
              <button v-for="t in TYPES" :key="t.value" class="btn filter-chip" :class="chip('types', t.value)" @click="f.toggle('types', t.value)">{{ t.label }}</button>
            </div>
          </div>
          <div>
            <div class="small text-body-secondary mb-1">顏色</div>
            <div class="d-flex gap-1">
              <button v-for="c in COLORS" :key="c.value" class="btn filter-chip" :class="chip('colors', c.value)" @click="f.toggle('colors', c.value)">
                <span class="color-dot" :style="{ background: c.hex }"></span> {{ c.label }}
              </button>
            </div>
          </div>
          <div>
            <div class="small text-body-secondary mb-1">等級</div>
            <div class="d-flex gap-1">
              <button v-for="l in LEVELS" :key="l" class="btn filter-chip" :class="chip('levels', l)" @click="f.toggle('levels', l)">Lv{{ l }}</button>
            </div>
          </div>
          <div>
            <div class="small text-body-secondary mb-1">費用</div>
            <div class="d-flex gap-1">
              <button v-for="c in costs" :key="c" class="btn filter-chip" :class="chip('costs', c)" @click="f.toggle('costs', c)">{{ c }}</button>
            </div>
          </div>
          <div>
            <div class="small text-body-secondary mb-1">觸發</div>
            <div class="d-flex flex-wrap gap-1">
              <button class="btn filter-chip" :class="f.hasTrigger ? 'btn-dark' : 'btn-outline-secondary'" @click="f.hasTrigger = !f.hasTrigger">有觸發</button>
              <button v-for="t in triggers" :key="t" class="btn filter-chip" :class="chip('triggers', t)" @click="f.toggle('triggers', t)">{{ triggerLabel(t) }}</button>
            </div>
          </div>
          <div class="flex-grow-1" style="min-width: 12rem; max-width: 20rem;">
            <div class="small text-body-secondary mb-1">特徵</div>
            <select class="form-select form-select-sm" @change="(e) => { if (e.target.value) f.toggle('traits', e.target.value); e.target.value = ''; }">
              <option value="">選擇特徵…</option>
              <option v-for="t in cards.traits" :key="t" :value="t" :disabled="f.traits.includes(t)">{{ t }}</option>
            </select>
            <div v-if="f.traits.length" class="d-flex flex-wrap gap-1 mt-1">
              <span v-for="t in f.traits" :key="t" class="badge text-bg-secondary">
                {{ t }} <i class="bi bi-x" role="button" @click="f.toggle('traits', t)"></i>
              </span>
            </div>
          </div>
          <div class="align-self-end ms-auto">
            <button class="btn btn-sm btn-link text-decoration-none" :disabled="!f.activeCount" @click="f.reset()">
              <i class="bi bi-arrow-counterclockwise"></i> 清除
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
