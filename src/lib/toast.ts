import { create } from 'zustand';

export type ToastTone = 'success' | 'error' | 'warning' | 'info';

export interface ToastLine {
  label: string;
  value: string;
}

export interface ToastItem {
  id: number;
  tone: ToastTone;
  title: string;
  detail?: string;
  lines?: ToastLine[];
}

export interface ToastInput extends Omit<ToastItem, 'id'> {
  durationMs?: number;
}

interface ToastState {
  toasts: ToastItem[];
  push: (input: ToastInput) => number;
  dismiss: (id: number) => void;
}

const MAX_TOASTS = 4;
const timers = new Map<number, ReturnType<typeof setTimeout>>();
let nextId = 1;

export const useToastStore = create<ToastState>((set, get) => ({
  toasts: [],
  push: ({ durationMs = 6000, ...item }) => {
    const id = nextId++;
    set((s) => {
      const toasts = [...s.toasts, { ...item, id }];
      const overflow = toasts.slice(0, Math.max(0, toasts.length - MAX_TOASTS));
      for (const t of overflow) {
        const timer = timers.get(t.id);
        if (timer !== undefined) clearTimeout(timer);
        timers.delete(t.id);
      }
      return { toasts: toasts.slice(-MAX_TOASTS) };
    });
    timers.set(
      id,
      setTimeout(() => get().dismiss(id), durationMs)
    );
    return id;
  },
  dismiss: (id) => {
    const timer = timers.get(id);
    if (timer !== undefined) clearTimeout(timer);
    timers.delete(id);
    set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
  },
}));

export function toast(input: ToastInput): number {
  return useToastStore.getState().push(input);
}
