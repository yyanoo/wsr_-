<script setup>
import { computed } from 'vue';
import { useDeckStore } from '../stores/deck.js';
import { COLORS, triggerLabel } from '../utils/constants.js';

const deck = useDeckStore();
const s = computed(() => deck.stats);
const max = (obj) => Math.max(1, ...Object.values(obj));
const pct = (n, total) => `${Math.round((n / Math.max(1, total)) * 100)}%`;
</script>

<template>
  <div class="small">
    <h6 class="text-body-secondary">等級分佈（不含高潮）</h6>
    <div v-for="(n, lv) in s.levels" :key="lv" class="d-flex align-items-center gap-2 mb-1">
      <span style="width: 2.5rem">Lv{{ lv }}</span>
      <div class="progress flex-grow-1 stat-bar">
        <div class="progress-bar bg-secondary" :style="{ width: pct(n, max(s.levels)) }"></div>
      </div>
      <span class="text-end" style="width: 1.5rem">{{ n }}</span>
    </div>

    <h6 class="text-body-secondary mt-3">顏色</h6>
    <div class="progress stat-bar mb-1">
      <div
        v-for="c in COLORS.filter((c) => s.colors[c.value])" :key="c.value"
        class="progress-bar" :style="{ width: pct(s.colors[c.value], deck.total), background: c.hex }"
        :title="`${c.label} ${s.colors[c.value]}`"
      >{{ s.colors[c.value] }}</div>
    </div>

    <h6 class="text-body-secondary mt-3">種類</h6>
    <div class="d-flex gap-3">
      <span>角色 <strong>{{ s.types.CH }}</strong></span>
      <span>事件 <strong>{{ s.types.EV }}</strong></span>
      <span>高潮 <strong>{{ s.types.CX }}</strong></span>
    </div>

    <h6 class="text-body-secondary mt-3">觸發</h6>
    <div v-if="Object.keys(s.triggers).length" class="d-flex flex-wrap gap-1">
      <span v-for="(n, t) in s.triggers" :key="t" class="badge text-bg-light border">{{ triggerLabel(t) }} × {{ n }}</span>
    </div>
    <div v-else class="text-body-secondary">無</div>
    <div class="mt-1 text-body-secondary">魂觸發圖示合計 {{ s.soulTriggers }}</div>
  </div>
</template>
