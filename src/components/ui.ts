import type { PaymentStatus, WebhookOutcome } from '../types/payment';

export const btn =
  'inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50';
export const btnPrimary = `${btn} bg-ink-700 text-white hover:bg-ink-800`;
export const btnSecondary = `${btn} border border-stone-300 bg-white text-stone-800 hover:bg-stone-100`;
export const btnGhost = `${btn} text-stone-700 hover:bg-stone-100`;
export const btnDanger = `${btn} border border-red-300 bg-white text-red-700 hover:bg-red-50`;

export const input =
  'mt-1 block w-full rounded-md border border-stone-300 bg-white px-2.5 py-1.5 text-sm text-stone-900 placeholder:text-stone-400 focus:border-ink-600 focus:outline-none focus:ring-1 focus:ring-ink-600';
export const select = `${input} pr-8`;
export const label = 'block text-xs font-medium text-stone-600';

export const panel = 'rounded-md border border-stone-200 bg-white';
export const panelHeader = 'flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 px-4 py-3';
export const sectionTitle = 'text-sm font-semibold text-stone-900';
export const muted = 'text-xs text-stone-500';

export const th = 'px-3 py-2 text-left text-xs font-medium text-stone-500';
export const thNum = 'px-3 py-2 text-right text-xs font-medium text-stone-500';
export const td = 'px-3 py-2 align-middle';
export const tdNum = 'px-3 py-2 text-right align-middle tabular-nums';

export const STATUS_LABEL: Record<PaymentStatus, string> = {
  INITIATED: 'Initiated',
  PENDING: 'Pending',
  SETTLED: 'Settled',
  FAILED: 'Failed',
  REFUNDED: 'Refunded',
};

export const STATUS_STYLE: Record<PaymentStatus, string> = {
  INITIATED: 'bg-sky-50 text-sky-800 ring-sky-200',
  PENDING: 'bg-amber-50 text-amber-800 ring-amber-200',
  SETTLED: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
  FAILED: 'bg-red-50 text-red-700 ring-red-200',
  REFUNDED: 'bg-stone-100 text-stone-700 ring-stone-300',
};

export const OUTCOME_LABEL: Record<WebhookOutcome, string> = {
  PROCESSED: 'Processed',
  DUPLICATE_IGNORED: 'Duplicate, ignored',
  DELIVERY_FAILED: 'Delivery failed',
};

export const OUTCOME_STYLE: Record<WebhookOutcome, string> = {
  PROCESSED: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
  DUPLICATE_IGNORED: 'bg-stone-100 text-stone-600 ring-stone-300',
  DELIVERY_FAILED: 'bg-red-50 text-red-700 ring-red-200',
};

export const CHART_COLORS: Record<'SETTLED' | 'PENDING' | 'FAILED' | 'REFUNDED', string> = {
  SETTLED: '#1d4a72',
  PENDING: '#c2892b',
  FAILED: '#b4473b',
  REFUNDED: '#a8a29e',
};
