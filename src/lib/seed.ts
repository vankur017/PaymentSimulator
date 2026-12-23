import type {
  GatewayProvider,
  PaymentRail,
  PaymentStatus,
  TransactionRecord,
  WebhookEvent,
} from '../types/payment';
import { computeFeeBreakdown, RAIL_FEE_BPS } from './money';
import { makeUtr, type DigitSource } from './ids';
import { buildMockWebhook, EVENT_FOR_STATUS } from './webhookSimulator';
import { settlementBatchFor } from './format';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SEED = 20261214;
const BASE_MS = Date.UTC(2026, 11, 14, 4, 0, 0);
const MINUTE = 60_000;

interface SeedRow {
  rail: PaymentRail;
  gateway: GatewayProvider;
  status: PaymentStatus;
  amountPaise: number;
  ref: string;
  hoursAfterBase: number;
  failureReason?: string;
  finalWebhookCode?: number;
  missedSettlementWebhook?: boolean;
}

const ROWS: SeedRow[] = [
  { rail: 'UPI', gateway: 'RAZORPAY', status: 'SETTLED', amountPaise: 249_900, ref: 'rahul.sharma@okhdfcbank', hoursAfterBase: 0 },
  { rail: 'CARD', gateway: 'CASHFREE', status: 'SETTLED', amountPaise: 1_849_900, ref: 'Visa XXXX XXXX XXXX 4242', hoursAfterBase: 3 },
  { rail: 'UPI', gateway: 'PAYU', status: 'SETTLED', amountPaise: 59_900, ref: 'ananya.das@oksbi', hoursAfterBase: 7 },
  { rail: 'NEFT', gateway: 'RAZORPAY', status: 'SETTLED', amountPaise: 8_450_000, ref: '50100234567812 / HDFC0001234', hoursAfterBase: 22 },
  { rail: 'IMPS', gateway: 'CASHFREE', status: 'SETTLED', amountPaise: 1_200_000, ref: '00011020004567 / SBIN0004521', hoursAfterBase: 26 },
  {
    rail: 'UPI', gateway: 'RAZORPAY', status: 'FAILED', amountPaise: 320_000, ref: '9820012345@ybl', hoursAfterBase: 30,
    failureReason: 'Payer PSP declined (U30, simulated)',
  },
  { rail: 'RTGS', gateway: 'PAYU', status: 'SETTLED', amountPaise: 125_000_000, ref: '918010045678923 / UTIB0000342', hoursAfterBase: 47 },
  { rail: 'WALLET', gateway: 'RAZORPAY', status: 'SETTLED', amountPaise: 34_900, ref: 'wallet:9876501234', hoursAfterBase: 50 },
  { rail: 'CARD', gateway: 'RAZORPAY', status: 'REFUNDED', amountPaise: 499_900, ref: 'Mastercard XXXX XXXX XXXX 5100', hoursAfterBase: 54 },
  { rail: 'UPI', gateway: 'CASHFREE', status: 'SETTLED', amountPaise: 1_500_000, ref: 'priya.iyer@okicici', hoursAfterBase: 70 },
  {
    rail: 'IMPS', gateway: 'PAYU', status: 'FAILED', amountPaise: 4_500_000, ref: '10023456789 / ICIC0006215', hoursAfterBase: 74,
    failureReason: 'Beneficiary bank timeout (simulated)', finalWebhookCode: 504,
  },
  { rail: 'NEFT', gateway: 'CASHFREE', status: 'SETTLED', amountPaise: 23_000_000, ref: '4512367890 / KKBK0000958', hoursAfterBase: 96 },
  { rail: 'UPI', gateway: 'RAZORPAY', status: 'SETTLED', amountPaise: 89_900, ref: 'arjun.mehta@ybl', hoursAfterBase: 99 },
  {
    rail: 'CARD', gateway: 'PAYU', status: 'FAILED', amountPaise: 1_299_900, ref: 'RuPay XXXX XXXX XXXX 8431', hoursAfterBase: 102,
    failureReason: 'Issuer declined: insufficient funds (simulated)',
  },
  { rail: 'UPI', gateway: 'PAYU', status: 'REFUNDED', amountPaise: 219_900, ref: 'sneha.reddy@okaxis', hoursAfterBase: 118 },
  { rail: 'WALLET', gateway: 'CASHFREE', status: 'SETTLED', amountPaise: 129_900, ref: 'wallet:9123405678', hoursAfterBase: 122 },
  { rail: 'RTGS', gateway: 'RAZORPAY', status: 'PENDING', amountPaise: 340_000_000, ref: '50200011223344 / HDFC0000060', hoursAfterBase: 142 },
  { rail: 'UPI', gateway: 'CASHFREE', status: 'SETTLED', amountPaise: 45_000, ref: 'kabir.singh@ibl', hoursAfterBase: 146 },
  { rail: 'IMPS', gateway: 'RAZORPAY', status: 'SETTLED', amountPaise: 7_500_000, ref: '33445566778 / SBIN0011357', hoursAfterBase: 165 },
  { rail: 'CARD', gateway: 'CASHFREE', status: 'SETTLED', amountPaise: 2_999_900, ref: 'Visa XXXX XXXX XXXX 1881', hoursAfterBase: 168 },
  { rail: 'UPI', gateway: 'RAZORPAY', status: 'PENDING', amountPaise: 1_250_000, ref: 'vikram.nair@paytm', hoursAfterBase: 190 },
  {
    rail: 'NEFT', gateway: 'PAYU', status: 'PENDING', amountPaise: 6_200_000, ref: '7700112233 / UTIB0002981', hoursAfterBase: 196,
    missedSettlementWebhook: true,
  },
];

function stepsFor(row: SeedRow): Array<{ status: PaymentStatus; minutes: number }> {
  const bankRail = row.rail === 'NEFT' || row.rail === 'RTGS' || row.rail === 'IMPS';
  const settleAfter = row.rail === 'NEFT' ? 45 : row.rail === 'RTGS' ? 12 : 2;
  switch (row.status) {
    case 'SETTLED':
      return bankRail
        ? [{ status: 'PENDING', minutes: 1 }, { status: 'SETTLED', minutes: settleAfter }]
        : [{ status: 'SETTLED', minutes: 1 }];
    case 'FAILED':
      return [{ status: 'PENDING', minutes: 1 }, { status: 'FAILED', minutes: 3 }];
    case 'REFUNDED':
      return [{ status: 'SETTLED', minutes: 1 }, { status: 'REFUNDED', minutes: 2 * 24 * 60 }];
    case 'PENDING':
      return [{ status: 'PENDING', minutes: 1 }];
    case 'INITIATED':
      return [{ status: 'INITIATED', minutes: 0 }];
    default:
      return [];
  }
}

export interface SeedData {
  transactions: TransactionRecord[];
  webhooks: WebhookEvent[];
  processedEventKeys: string[];
}

export function buildSeedData(): SeedData {
  const rng = mulberry32(SEED);
  const digit: DigitSource = () => Math.floor(rng() * 10);
  const hex = (n: number) => Array.from({ length: n }, () => Math.floor(rng() * 16).toString(16)).join('');

  const transactions: TransactionRecord[] = [];
  const webhooks: WebhookEvent[] = [];

  for (const row of ROWS) {
    const createdMs = BASE_MS + row.hoursAfterBase * 60 * MINUTE + Math.floor(rng() * 50) * MINUTE;
    const createdAt = new Date(createdMs).toISOString();
    const { feePaise, gstPaise, netSettledPaise } = computeFeeBreakdown(row.amountPaise, RAIL_FEE_BPS[row.rail]);

    const base: TransactionRecord = {
      id: `pay_${hex(12)}`,
      utr: makeUtr(row.rail, digit),
      rail: row.rail,
      gateway: row.gateway,
      status: 'INITIATED',
      amountPaise: row.amountPaise,
      feePaise,
      gstPaise,
      netSettledPaise,
      customerRef: row.ref,
      correlationId: `corr_${hex(12)}`,
      createdAt,
      updatedAt: createdAt,
      origin: 'seed',
    };

    let snapshot = base;
    const steps = stepsFor(row);
    steps.forEach((step, i) => {
      const at = new Date(createdMs + step.minutes * MINUTE).toISOString();
      const isLast = i === steps.length - 1;
      snapshot = {
        ...snapshot,
        status: step.status,
        updatedAt: at,
        settlementBatch: step.status === 'SETTLED' ? settlementBatchFor(at) : snapshot.settlementBatch,
        failureReason: step.status === 'FAILED' ? row.failureReason : undefined,
      };
      const event = EVENT_FOR_STATUS[step.status];
      webhooks.push(
        buildMockWebhook(snapshot, event, isLast ? (row.finalWebhookCode ?? 200) : 200, {
          id: `evt_${hex(12)}`,
          timestamp: at,
          idempotencyKey: `${snapshot.id}:${event}:1`,
          trigger: 'seed',
        })
      );
    });

    if (row.missedSettlementWebhook) {
      const at = new Date(createdMs + 50 * MINUTE).toISOString();
      const announced: TransactionRecord = { ...snapshot, status: 'SETTLED', settlementBatch: settlementBatchFor(at) };
      const event = EVENT_FOR_STATUS.SETTLED;
      webhooks.push(
        buildMockWebhook(announced, event, 504, {
          id: `evt_${hex(12)}`,
          timestamp: at,
          idempotencyKey: `${snapshot.id}:${event}:1`,
          trigger: 'seed',
        })
      );
    }

    transactions.push(snapshot);
  }

  transactions.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  webhooks.sort((a, b) => b.timestamp.localeCompare(a.timestamp));

  return {
    transactions,
    webhooks,
    processedEventKeys: webhooks.filter((w) => w.outcome === 'PROCESSED').map((w) => w.idempotencyKey),
  };
}
