export const TYPES = [
  { value: 'CH', label: '角色' },
  { value: 'EV', label: '事件' },
  { value: 'CX', label: '高潮' },
];
export const TYPE_LABEL = Object.fromEntries(TYPES.map((t) => [t.value, t.label]));

export const COLORS = [
  { value: 'yellow', label: '黃', hex: '#e8b400' },
  { value: 'green', label: '綠', hex: '#2e9e4f' },
  { value: 'red', label: '紅', hex: '#d63a3a' },
  { value: 'blue', label: '藍', hex: '#2f6fd6' },
];
export const COLOR_MAP = Object.fromEntries(COLORS.map((c) => [c.value, c]));

export const TRIGGER_LABEL = {
  soul: '魂', shot: '射擊', choice: '選擇', treasure: '寶物', salvage: '回收',
  draw: '抽牌', gate: '門', bounce: '彈回', stock: '資源',
};
export const triggerLabel = (t) => TRIGGER_LABEL[t] ?? t;

export const LEVELS = [0, 1, 2, 3];

export const SORTS = [
  { value: 'no', label: '卡號' },
  { value: 'level', label: '等級' },
  { value: 'power', label: '攻擊力' },
  { value: 'cost', label: '費用' },
  { value: 'name', label: '卡名' },
];
