<script setup>
import { computed, ref } from 'vue';
import { COLOR_MAP } from '../utils/constants.js';

const props = defineProps({
  card: { type: Object, required: true },
  count: { type: Number, default: 0 },
});
const emit = defineEmits(['add', 'remove', 'info']);

const failed = ref(false);
const picture = computed(() => props.card.pictures[0]);
</script>

<template>
  <div
    class="card-thumb" :class="{ 'in-deck': count > 0, 'is-cx': card.type === 'CX' }"
    :title="`${card.cardNo} ${card.name}\n左鍵：加入　右鍵：移除`"
    tabindex="0"
    @click="emit('add', card)"
    @contextmenu.prevent="emit('remove', card)"
    @keydown.enter="emit('add', card)"
    @keydown.delete="emit('remove', card)"
  >
    <img v-if="!failed" :src="picture.url" :alt="card.name" loading="lazy" @error="failed = true" />
    <div v-else class="fallback">
      <span class="color-dot mx-auto mb-1" :style="{ background: COLOR_MAP[card.color]?.hex }"></span>
      <strong>{{ card.name }}</strong>
      <span class="text-body-secondary">{{ card.cardNo }}</span>
    </div>
    <span v-if="count" class="badge rounded-pill count-badge text-bg-danger">{{ count }}</span>
    <button
      type="button" class="btn btn-sm btn-light info-btn rounded-circle shadow-sm" aria-label="卡片詳細"
      @click.stop="emit('info', card)"
    >
      <i class="bi bi-info-lg"></i>
    </button>
  </div>
</template>
