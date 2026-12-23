export type PaymentRail = 'UPI' | 'IMPS' | 'NEFT' | 'RTGS' | 'CARD' | 'WALLET';
export type GatewayProvider = 'RAZORPAY' | 'CASHFREE' | 'PAYU';
export type PaymentStatus = 'INITIATED' | 'PENDING' | 'SETTLED' | 'FAILED' | 'REFUNDED';
export type NetworkMode = 'NORMAL' | 'SLOW' | 'PENDING_POLL' | 'TIMEOUT_504';

export const PAYMENT_RAILS: readonly PaymentRail[] = ['UPI', 'IMPS', 'NEFT', 'RTGS', 'CARD', 'WALLET'];
export const PAYMENT_STATUSES: readonly PaymentStatus[] = [
  'INITIATED',
  'PENDING',
  'SETTLED',
  'FAILED',
  'REFUNDED',
];
export const GATEWAYS: readonly GatewayProvider[] = ['RAZORPAY', 'CASHFREE', 'PAYU'];

export const GATEWAY_LABEL: Record<GatewayProvider, string> = {
  RAZORPAY: 'Razorpay',
  CASHFREE: 'Cashfree',
  PAYU: 'PayU',
};

export type TransactionOrigin = 'seed' | 'checkout' | 'qr';

export type StatusChangeSource = 'seed' | 'checkout' | 'qr' | 'poll' | 'manual' | 'webhook_replay';

export interface TransactionRecord {
  id: string;
  utr: string;
  rail: PaymentRail;
  gateway: GatewayProvider;
  status: PaymentStatus;
  amountPaise: number;
  feePaise: number;
  gstPaise: number;
  netSettledPaise: number;
  customerRef: string;
  correlationId: string;
  createdAt: string;
  updatedAt: string;
  origin: TransactionOrigin;
  settlementBatch?: string;
  autoSettleAt?: string;
  failureReason?: string;
}

export type WebhookEventName =
  | 'payment.initiated'
  | 'payment.pending'
  | 'settlement.processed'
  | 'payment.failed'
  | 'refund.processed';

export type WebhookDelivery = 'ORIGINAL' | 'REPLAY';
export type WebhookOutcome = 'PROCESSED' | 'DUPLICATE_IGNORED' | 'DELIVERY_FAILED';

export interface WebhookEvent {
  id: string;
  event: WebhookEventName;
  transactionId: string;
  utr: string;
  toStatus: PaymentStatus;
  statusCode: number;
  correlationId: string;
  idempotencyKey: string;
  delivery: WebhookDelivery;
  outcome: WebhookOutcome;
  replayOf?: string;
  timestamp: string;
  payload: Record<string, unknown>;
}
