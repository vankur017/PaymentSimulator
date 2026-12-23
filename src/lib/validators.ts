import type { PaymentRail } from '../types/payment';

export const IFSC_REGEX = /^[A-Z]{4}0[A-Z0-9]{6}$/;
export const UPI_VPA_REGEX = /^[\w.-]{2,256}@[a-zA-Z]{2,64}$/;
export const ACCOUNT_NUMBER_REGEX = /^\d{9,18}$/;
export const INDIAN_MOBILE_REGEX = /^[6-9]\d{9}$/;

export const RTGS_MIN_PAISE = 20_000_000;
export const IMPS_MAX_PAISE = 50_000_000;
export const UPI_MAX_PAISE = 10_000_000;

export function isValidLuhn(rawCardNumber: string): boolean {
  const digits = rawCardNumber.replace(/\D/g, '');
  if (digits.length < 12 || digits.length > 19) return false;

  let sum = 0;
  let shouldDouble = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let digit = Number(digits[i]);
    if (shouldDouble) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    shouldDouble = !shouldDouble;
  }
  return sum % 10 === 0;
}

export function isValidIfsc(value: string): boolean {
  return IFSC_REGEX.test(value.trim().toUpperCase());
}

export function isValidVpa(value: string): boolean {
  return UPI_VPA_REGEX.test(value.trim());
}

export function isValidAccountNumber(value: string): boolean {
  return ACCOUNT_NUMBER_REGEX.test(value.trim());
}

export function isValidIndianMobile(value: string): boolean {
  return INDIAN_MOBILE_REGEX.test(value.trim());
}

export function validateRailAmountPaise(rail: PaymentRail, amountPaise: number): string | null {
  if (amountPaise <= 0) return 'Enter an amount greater than ₹0.';
  if (rail === 'RTGS' && amountPaise < RTGS_MIN_PAISE) {
    return 'RTGS typically applies to transfers of ₹2,00,000 or more.';
  }
  if (rail === 'IMPS' && amountPaise > IMPS_MAX_PAISE) {
    return 'IMPS single-transaction limit is generally ₹5,00,000.';
  }
  if (rail === 'UPI' && amountPaise > UPI_MAX_PAISE) {
    return 'UPI is capped at ₹1,00,000 per transaction for most merchant categories.';
  }
  return null;
}

export function isRtgsBelowMinimum(rail: PaymentRail, amountPaise: number): boolean {
  return rail === 'RTGS' && amountPaise > 0 && amountPaise < RTGS_MIN_PAISE;
}

export interface BeneficiaryInput {
  vpa: string;
  accountNumber: string;
  ifsc: string;
  cardNumber: string;
  walletMobile: string;
}

export function isBankRail(rail: PaymentRail): boolean {
  return rail === 'IMPS' || rail === 'NEFT' || rail === 'RTGS';
}

export function validateBeneficiary(rail: PaymentRail, b: BeneficiaryInput): string | null {
  if (rail === 'UPI') {
    return isValidVpa(b.vpa) ? null : 'VPA should look like name@bank, with no spaces.';
  }
  if (rail === 'WALLET') {
    return isValidIndianMobile(b.walletMobile) ? null : 'Wallet mobile must be 10 digits starting with 6-9.';
  }
  if (rail === 'CARD') {
    return isValidLuhn(b.cardNumber) ? null : 'Card number fails the Luhn checksum.';
  }
  if (!isValidAccountNumber(b.accountNumber)) return 'Account number should be 9-18 digits.';
  if (!isValidIfsc(b.ifsc)) return 'IFSC should be 4 letters, then 0, then 6 letters or digits (e.g. HDFC0001234).';
  return null;
}

export function cardNetwork(rawCardNumber: string): string {
  const d = rawCardNumber.replace(/\D/g, '');
  if (/^4/.test(d)) return 'Visa';
  if (/^(5[1-5]|2[2-7])/.test(d)) return 'Mastercard';
  if (/^(60|65|81|82|508)/.test(d)) return 'RuPay';
  if (/^3[47]/.test(d)) return 'Amex';
  return 'Card';
}

export function maskCardNumber(rawCardNumber: string): string {
  const d = rawCardNumber.replace(/\D/g, '');
  return `XXXX XXXX XXXX ${d.slice(-4)}`;
}

export function buildCustomerRef(rail: PaymentRail, b: BeneficiaryInput): string {
  if (rail === 'UPI') return b.vpa.trim().toLowerCase();
  if (rail === 'WALLET') return `wallet:${b.walletMobile.trim()}`;
  if (rail === 'CARD') return `${cardNetwork(b.cardNumber)} ${maskCardNumber(b.cardNumber)}`;
  return `${b.accountNumber.trim()} / ${b.ifsc.trim().toUpperCase()}`;
}
