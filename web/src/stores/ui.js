import { defineStore } from 'pinia';

let seq = 0;
const THEME_KEY = 'wsr.theme';

/** Browser's preferred color scheme; 'light' when matchMedia is unavailable (e.g. Node tests). */
const systemTheme = () => {
  try {
    return globalThis.window?.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  } catch {
    return 'light';
  }
};

export const useUiStore = defineStore('ui', {
  state: () => ({ toasts: [], theme: 'light' }),
  actions: {
    initializeTheme() {
      try {
        const saved = localStorage.getItem(THEME_KEY);
        if (saved === 'light' || saved === 'dark') {
          this.theme = saved;
        } else {
          // 優先取得瀏覽器預設主題偏好
          this.theme = systemTheme();
          if (saved !== null) this.toast('已儲存的主題無效，使用系統預設', 'warning');
        }
      } catch {
        // 無法讀取時使用瀏覽器預設
        this.theme = systemTheme();
        this.toast('無法讀取主題設定，使用系統預設', 'warning');
      }
      document.documentElement.setAttribute('data-bs-theme', this.theme);
    },
    toggleTheme() {
      this.theme = this.theme === 'light' ? 'dark' : 'light';
      document.documentElement.setAttribute('data-bs-theme', this.theme);
      try {
        localStorage.setItem(THEME_KEY, this.theme);
      } catch {
        this.toast('無法儲存主題設定', 'warning');
      }
    },
    toast(message, variant = 'success', ms = 2500) {
      const id = ++seq;
      this.toasts.push({ id, message, variant });
      setTimeout(() => this.dismiss(id), ms);
    },
    dismiss(id) {
      this.toasts = this.toasts.filter((t) => t.id !== id);
    },
  },
});
