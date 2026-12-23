import type { GatewayProvider, PaymentRail } from '../types/payment';
import { makeUtr, randomId } from './ids';

export const QR_TTL_MS = 5 * 60 * 1000;

export const SANDBOX_PAYEE_VPA = 'sandbox.merchant@payflow';

export interface FakeQrDraft {
  draftId: string;
  utr: string;
  rail: PaymentRail;
  gateway: GatewayProvider;
  amountPaise: number;
  customerRef: string;
  upiUri: string;
  expiresAt: number;
}

export function createFakeQrDraft(input: {
  rail: PaymentRail;
  gateway: GatewayProvider;
  amountPaise: number;
  customerRef: string;
}): FakeQrDraft {
  const draftId = randomId('qr', 10);
  const utr = makeUtr('UPI');
  const amountRupees = `${Math.trunc(input.amountPaise / 100)}.${String(input.amountPaise % 100).padStart(2, '0')}`;

  const params = new URLSearchParams({
    pa: SANDBOX_PAYEE_VPA,
    pn: 'PayFlow Hub Sandbox',
    tr: draftId,
    tn: 'SIMULATED - do not pay',
    am: amountRupees,
    cu: 'INR',
  });

  return {
    draftId,
    utr,
    rail: input.rail,
    gateway: input.gateway,
    amountPaise: input.amountPaise,
    customerRef: input.customerRef,
    upiUri: `upi://pay?${params.toString()}`,
    expiresAt: Date.now() + QR_TTL_MS,
  };
}
