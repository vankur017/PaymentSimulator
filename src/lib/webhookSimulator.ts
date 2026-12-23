import type {
  PaymentStatus,
  StatusChangeSource,
  TransactionRecord,
  WebhookEvent,
  WebhookEventName,
} from '../types/payment';
import { randomId } from './ids';

export const ALLOWED_TRANSITIONS: Readonly<Record<PaymentStatus, readonly PaymentStatus[]>> = {
  INITIATED: ['PENDING', 'SETTLED', 'FAILED'],
  PENDING: ['SETTLED', 'FAILED'],
  SETTLED: ['REFUNDED'],
  FAILED: ['PENDING'],
  REFUNDED: [],
};

export function canTransition(from: PaymentStatus, to: PaymentStatus): boolean {
  return ALLOWED_TRANSITIONS[from].includes(to);
}

export function allowedNextStatuses(from: PaymentStatus): readonly PaymentStatus[] {
  return ALLOWED_TRANSITIONS[from];
}

export const EVENT_FOR_STATUS: Record<PaymentStatus, WebhookEventName> = {
  INITIATED: 'payment.initiated',
  PENDING: 'payment.pending',
  SETTLED: 'settlement.processed',
  FAILED: 'payment.failed',
  REFUNDED: 'refund.processed',
};

export function isPaymentStatus(value: unknown): value is PaymentStatus {
  return (
    value === 'INITIATED' ||
    value === 'PENDING' ||
    value === 'SETTLED' ||
    value === 'FAILED' ||
    value === 'REFUNDED'
  );
}

export interface BuildWebhookOptions {
  id?: string;
  timestamp?: string;
  idempotencyKey?: string;
  trigger?: StatusChangeSource;
}

export function buildMockWebhook(
  tx: TransactionRecord,
  event: WebhookEventName,
  statusCode = 200,
  options: BuildWebhookOptions = {}
): WebhookEvent {
  const id = options.id ?? randomId('evt');
  const timestamp = options.timestamp ?? new Date().toISOString();
  const idempotencyKey = options.idempotencyKey ?? `${tx.id}:${event}:1`;

  return {
    id,
    event,
    transactionId: tx.id,
    utr: tx.utr,
    toStatus: tx.status,
    statusCode,
    correlationId: tx.correlationId,
    idempotencyKey,
    delivery: 'ORIGINAL',
    outcome: statusCode >= 500 ? 'DELIVERY_FAILED' : 'PROCESSED',
    timestamp,
    payload: {
      event_id: id,
      event,
      created_at: timestamp,
      idempotency_key: idempotencyKey,
      correlation_id: tx.correlationId,
      trigger: options.trigger ?? 'checkout',
      data: {
        transaction_id: tx.id,
        utr: tx.utr,
        rail: tx.rail,
        gateway: tx.gateway,
        status: tx.status,
        currency: 'INR',
        amount_paise: tx.amountPaise,
        fee_paise: tx.feePaise,
        gst_paise: tx.gstPaise,
        net_settled_paise: tx.netSettledPaise,
        settlement_batch: tx.settlementBatch ?? null,
        failure_reason: tx.failureReason ?? null,
      },
      signature: 'sandbox-unsigned',
      simulated: true,
    },
  };
}
