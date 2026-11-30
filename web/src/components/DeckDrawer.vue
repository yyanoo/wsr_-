<script setup>
import { onBeforeUnmount, onMounted, ref } from 'vue';
import { Offcanvas } from 'bootstrap';
import DeckPanel from './DeckPanel.vue';

defineProps({
  buttonClass: { type: String, default: 'btn btn-primary' },
  emptyMessage: { type: String, default: '關閉面板後點擊卡片加入牌組' },
});

const drawer = ref(null);

function closeDrawerForModal() {
  const instance = Offcanvas.getInstance(drawer.value);
  if (instance) instance.hide();
}

onMounted(() => {
  document.addEventListener('show.bs.modal', closeDrawerForModal);
});

onBeforeUnmount(() => {
  document.removeEventListener('show.bs.modal', closeDrawerForModal);
  const element = drawer.value;
  const instance = Offcanvas.getInstance(element);
  if (!instance) return;
  if (element.classList.contains('show') || element.classList.contains('showing') || element.classList.contains('hiding')) {
    element.addEventListener('hidden.bs.offcanvas', () => instance.dispose(), { once: true });
    instance.hide();
  } else {
    instance.dispose();
  }
});
</script>

<template>
  <div>
    <button :class="buttonClass" type="button" data-bs-toggle="offcanvas" data-bs-target="#drawer" aria-controls="drawer">
      <i class="bi bi-stack me-1"></i> <slot>開啟牌組</slot>
    </button>

    <div
      id="drawer" ref="drawer" class="offcanvas offcanvas-start deck-drawer" tabindex="-1"
      aria-labelledby="drawerTitle" data-bs-scroll="true"
    >
      <div class="offcanvas-header border-bottom">
        <h5 id="drawerTitle" class="offcanvas-title"><i class="bi bi-stack me-2"></i>牌組</h5>
        <button type="button" class="btn-close" data-bs-dismiss="offcanvas" aria-label="關閉"></button>
      </div>
      <div class="offcanvas-body p-0 d-flex flex-column">
        <DeckPanel :empty-message="emptyMessage" />
      </div>
    </div>
  </div>
</template>

<style scoped>
.deck-drawer {
  --bs-offcanvas-width: min(460px, 100vw);
}

.deck-drawer :deep(.deck-panel) {
  position: static;
  flex: 1;
  min-height: 0;
  max-height: none;
  border: 0;
  border-radius: 0;
  box-shadow: none !important;
}

.deck-drawer :deep(.deck-panel > .card-body) {
  min-height: 0;
}
</style>
