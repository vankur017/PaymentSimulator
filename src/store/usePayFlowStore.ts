import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type {
  GatewayProvider,
  NetworkMode,
  PaymentRail,
  PaymentStatus,
  StatusChangeSource,
  TransactionOrigin,
  TransactionRecord,
  WebhookEvent,
  WebhookEventName,
} from '../types/payment';
import { computeFeeBreakdown, RAIL_FEE_BPS } from '../lib/money';
import {
  buildMockWebhook,
  canTransition,
  EVENT_FOR_STATUS,
  isPaymentStatus,
} from '../lib/webhookSimulator';
import { makeUtr, randomId } from '../lib/ids';
import { buildSeedData } from '../lib/seed';
import { cancelAllPendingTimers, cancelPendingTimer } from '../lib/pendingTimers';
import { settlementBatchFor } from '../lib/format';

export const STORE_KEY = 'payflow-hub:demo';
export const STORE_VERSION = 2;
export const PENDING_POLL_DELAY_MS = 6000;

const MAX_TRANSACTIONS = 500;
const MAX_WEBHOOKS = 1000;

export interface RecordPaymentInput {
  rail: PaymentRail;
  gateway: GatewayProvider;
  amountPaise: number;
  customerRef: string;
  status: PaymentStatus;
  utr?: string;
  origin?: TransactionOrigin;
  autoSettle?: boolean;
  failureReason?: string;
  webhookStatusCode?: number;
}

export type TransitionResult =
  | { ok: true; tx: TransactionRecord; event: WebhookEvent }
  | { ok: false; reason: string };

export interface ReplayResult {
  event: WebhookEvent;
  applied: boolean;
}

interface PayFlowState {
  transactions: TransactionRecord[];
  webhooks: WebhookEvent[];
  processedEventKeys: string[];
  networkMode: NetworkMode;
  maskPii: boolean;
  setNetworkMode: (mode: NetworkMode) => void;
  toggleMaskPii: () => void;
  recordPayment: (input: RecordPaymentInput) => TransactionRecord;
  updateTransactionStatus: (
    id: string,
    status: PaymentStatus,
    source?: StatusChangeSource
  ) => TransitionResult;
  replayWebhook: (eventId: string) => ReplayResult | null;
  resetDemoData: () => void;
}

type PersistedSlice = Pick<
  PayFlowState,
  'transactions' | 'webhooks' | 'processedEventKeys' | 'networkMode' | 'maskPii'
>;

function freshSlice(): PersistedSlice {
  return { ...buildSeedData(), networkMode: 'NORMAL', maskPii: true };
}

function isPersistedSlice(value: unknown): value is PersistedSlice {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Partial<Record<keyof PersistedSlice, unknown>>;
  return (
    Array.isArray(v.transactions) &&
    Array.isArray(v.webhooks) &&
    Array.isArray(v.processedEventKeys) &&
    typeof v.networkMode === 'string' &&
    typeof v.maskPii === 'boolean'
  );
}

function nextIdempotencyKey(webhooks: WebhookEvent[], txId: string, event: WebhookEventName): string {
  const seq = webhooks.filter(
    (w) => w.transactionId === txId && w.event === event && w.delivery === 'ORIGINAL'
  ).length;
  return `${txId}:${event}:${seq + 1}`;
}

function applyStatus(tx: TransactionRecord, status: PaymentStatus, atIso: string): TransactionRecord {
  return {
    ...tx,
    status,
    updatedAt: atIso,
    autoSettleAt: undefined,
    settlementBatch: status === 'SETTLED' ? settlementBatchFor(atIso) : tx.settlementBatch,
    failureReason: status === 'FAILED' ? (tx.failureReason ?? 'Marked failed by operator') : tx.failureReason,
  };
}

function addProcessedKey(keys: string[], event: WebhookEvent): string[] {
  return event.outcome === 'PROCESSED' && !keys.includes(event.idempotencyKey)
    ? [...keys, event.idempotencyKey]
    : keys;
}

export const usePayFlowStore = create<PayFlowState>()(
  persist(
    (set, get) => ({
      ...freshSlice(),

      setNetworkMode: (networkMode) => set({ networkMode }),
      toggleMaskPii: () => set((s) => ({ maskPii: !s.maskPii })),

      recordPayment: (input) => {
        const now = new Date();
        const nowIso = now.toISOString();
        const { feePaise, gstPaise, netSettledPaise } = computeFeeBreakdown(
          input.amountPaise,
          RAIL_FEE_BPS[input.rail]
        );
        const tx: TransactionRecord = {
          id: randomId('pay'),
          utr: input.utr ?? makeUtr(input.rail),
          rail: input.rail,
          gateway: input.gateway,
          status: input.status,
          amountPaise: input.amountPaise,
          feePaise,
          gstPaise,
          netSettledPaise,
          customerRef: input.customerRef,
          correlationId: randomId('corr'),
          createdAt: nowIso,
          updatedAt: nowIso,
          origin: input.origin ?? 'checkout',
          settlementBatch: input.status === 'SETTLED' ? settlementBatchFor(nowIso) : undefined,
          autoSettleAt:
            input.autoSettle && input.status === 'PENDING'
              ? new Date(now.getTime() + PENDING_POLL_DELAY_MS).toISOString()
              : undefined,
          failureReason: input.failureReason,
        };
        const eventName = EVENT_FOR_STATUS[tx.status];
        const event = buildMockWebhook(tx, eventName, input.webhookStatusCode ?? 200, {
          timestamp: nowIso,
          idempotencyKey: nextIdempotencyKey(get().webhooks, tx.id, eventName),
          trigger: tx.origin === 'qr' ? 'qr' : 'checkout',
        });
        set((s) => ({
          transactions: [tx, ...s.transactions].slice(0, MAX_TRANSACTIONS),
          webhooks: [event, ...s.webhooks].slice(0, MAX_WEBHOOKS),
          processedEventKeys: addProcessedKey(s.processedEventKeys, event),
        }));
        return tx;
      },

      updateTransactionStatus: (id, status, source = 'manual') => {
        const current = get().transactions.find((t) => t.id === id);
        if (!current) return { ok: false, reason: 'Transaction not found.' };
        if (!canTransition(current.status, status)) {
          return { ok: false, reason: `${current.status} → ${status} is not an allowed transition.` };
        }

        cancelPendingTimer(id);

        const nowIso = new Date().toISOString();
        const tx = applyStatus(current, status, nowIso);
        const eventName = EVENT_FOR_STATUS[status];
        const event = buildMockWebhook(tx, eventName, 200, {
          timestamp: nowIso,
          idempotencyKey: nextIdempotencyKey(get().webhooks, id, eventName),
          trigger: source,
        });
        set((s) => ({
          transactions: s.transactions.map((t) => (t.id === id ? tx : t)),
          webhooks: [event, ...s.webhooks].slice(0, MAX_WEBHOOKS),
          processedEventKeys: addProcessedKey(s.processedEventKeys, event),
        }));
        return { ok: true, tx, event };
      },

      replayWebhook: (eventId) => {
        const { webhooks, transactions, processedEventKeys } = get();
        const original = webhooks.find((w) => w.id === eventId);
        if (!original) return null;

        const nowIso = new Date().toISOString();
        const duplicate = processedEventKeys.includes(original.idempotencyKey);
        const tx = transactions.find((t) => t.id === original.transactionId);

        const canApply =
          !duplicate && tx !== undefined && isPaymentStatus(original.toStatus) && canTransition(tx.status, original.toStatus);
        const nextTx: TransactionRecord | null =
          canApply && tx ? applyStatus(tx, original.toStatus, nowIso) : null;
        if (nextTx) cancelPendingTimer(nextTx.id);
        const applied = nextTx !== null;

        const replayId = randomId('evt');
        const replay: WebhookEvent = {
          ...original,
          id: replayId,
          delivery: 'REPLAY',
          replayOf: original.replayOf ?? original.id,
          statusCode: 200,
          outcome: duplicate ? 'DUPLICATE_IGNORED' : 'PROCESSED',
          timestamp: nowIso,
          payload: {
            ...original.payload,
            event_id: replayId,
            replayed_at: nowIso,
            replay_of: original.replayOf ?? original.id,
          },
        };

        set((s) => ({
          transactions: nextTx
            ? s.transactions.map((t): TransactionRecord => (t.id === nextTx.id ? nextTx : t))
            : s.transactions,
          webhooks: [replay, ...s.webhooks].slice(0, MAX_WEBHOOKS),
          processedEventKeys: duplicate ? s.processedEventKeys : addProcessedKey(s.processedEventKeys, replay),
        }));

        return { event: replay, applied };
      },

      resetDemoData: () => {
        cancelAllPendingTimers();
        set(freshSlice());
      },
    }),
    {
      name: STORE_KEY,
      version: STORE_VERSION,
      storage: createJSONStorage(() => localStorage),
      partialize: (s): PersistedSlice => ({
        transactions: s.transactions,
        webhooks: s.webhooks,
        processedEventKeys: s.processedEventKeys,
        networkMode: s.networkMode,
        maskPii: s.maskPii,
      }),
      migrate: (): PersistedSlice => freshSlice(),
      merge: (persisted, current) => (isPersistedSlice(persisted) ? { ...current, ...persisted } : current),
    }
  )
);
