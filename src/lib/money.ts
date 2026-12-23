import type { PaymentRail } from '../types/payment';

const inrFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const inrCompactFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  notation: 'compact',
  maximumFractionDigits: 1,
});

export function parseRupeesToPaise(input: string): number | null {
  const cleaned = input.replace(/[,\s₹]/g, '');
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(cleaned);
  if (!match) return null;
  const rupees = Number(match[1]);
  const fraction = Number((match[2] ?? '').padEnd(2, '0'));
  const paise = rupees * 100 + fraction;
  return Number.isSafeInteger(paise) ? paise : null;
}

export function rupeesToPaise(rupeesInput: string | number): number {
  if (typeof rupeesInput === 'number') {
    if (!Number.isFinite(rupeesInput) || rupeesInput <= 0) return 0;
    return Math.round(rupeesInput * 100);
  }
  const paise = parseRupeesToPaise(rupeesInput);
  return paise !== null && paise > 0 ? paise : 0;
}

export function paiseToRupeeString(paise: number): string {
  const sign = paise < 0 ? '-' : '';
  const abs = Math.abs(paise);
  return `${sign}${Math.trunc(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
}

export function formatPaiseINR(paise: number): string {
  return inrFormatter.format(paise / 100);
}

export function formatPaiseCompact(paise: number): string {
  return inrCompactFormatter.format(paise / 100);
}

export function sumPaise(values: readonly number[]): number {
  return values.reduce((acc, v) => acc + v, 0);
}

export const RAIL_FEE_BPS: Record<PaymentRail, number> = {
  UPI: 0,
  CARD: 190,
  WALLET: 175,
  IMPS: 50,
  NEFT: 30,
  RTGS: 10,
};

export const GST_ON_FEES_PERCENT = 18;

export function computeFeeBreakdown(amountPaise: number, bps = 180) {
  const feePaise = Math.round((amountPaise * bps) / 10_000);
  const gstPaise = Math.round((feePaise * GST_ON_FEES_PERCENT) / 100);
  const netSettledPaise = Math.max(0, amountPaise - feePaise - gstPaise);
  return { feePaise, gstPaise, netSettledPaise };
}
