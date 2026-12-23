import type { PaymentStatus, WebhookOutcome } from '../types/payment';
import { OUTCOME_LABEL, OUTCOME_STYLE, STATUS_LABEL, STATUS_STYLE } from './ui';

const base = 'inline-flex items-center whitespace-nowrap rounded px-1.5 py-0.5 text-xs font-medium ring-1 ring-inset';

export function StatusBadge({ status }: { status: PaymentStatus }) {
  return <span className={`${base} ${STATUS_STYLE[status]}`}>{STATUS_LABEL[status]}</span>;
}

export function OutcomeBadge({ outcome }: { outcome: WebhookOutcome }) {
  return <span className={`${base} ${OUTCOME_STYLE[outcome]}`}>{OUTCOME_LABEL[outcome]}</span>;
}
