import type { PaymentRail } from '../types/payment';

export type DigitSource = () => number;

function cryptoByte(): number {
  const buf = new Uint8Array(1);
  crypto.getRandomValues(buf);
  return buf[0];
}

export const cryptoDigit: DigitSource = () => {
  let b = cryptoByte();
  while (b >= 250) b = cryptoByte();
  return b % 10;
};

export function digits(count: number, source: DigitSource = cryptoDigit): string {
  let out = '';
  for (let i = 0; i < count; i++) out += String(source());
  return out;
}

export function randomHex(length: number): string {
  const bytes = new Uint8Array(Math.ceil(length / 2));
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, length);
}

export function randomId(prefix: string, length = 12): string {
  return `${prefix}_${randomHex(length)}`;
}

const BANK_CODES = ['HDFC', 'ICIC', 'SBIN', 'UTIB', 'KKBK'] as const;

export function makeUtr(rail: PaymentRail, source: DigitSource = cryptoDigit): string {
  const bank = BANK_CODES[source() % BANK_CODES.length];
  switch (rail) {
    case 'NEFT':
      return `${bank}N${digits(11, source)}`;
    case 'RTGS':
      return `${bank}R${digits(17, source)}`;
    case 'WALLET':
      return `WLT${digits(12, source)}`;
    case 'UPI':
    case 'IMPS':
    case 'CARD':
      return `6${digits(11, source)}`;
    default:
      return `6${digits(11, source)}`;
  }
}
