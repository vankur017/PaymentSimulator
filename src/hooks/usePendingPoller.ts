import { useEffect } from 'react';
import { usePayFlowStore } from '../store/usePayFlowStore';
import {
  cancelAllPendingTimers,
  hasPendingTimer,
  schedulePendingTimer,
} from '../lib/pendingTimers';
import { toast } from '../lib/toast';

const MIN_RESUME_DELAY_MS = 1500;

export function usePendingPoller() {
  const transactions = usePayFlowStore((s) => s.transactions);

  useEffect(() => {
    for (const tx of transactions) {
      if (tx.status !== 'PENDING' || !tx.autoSettleAt || hasPendingTimer(tx.id)) continue;
      const delay = Math.max(MIN_RESUME_DELAY_MS, Date.parse(tx.autoSettleAt) - Date.now());
      schedulePendingTimer(tx.id, delay, () => {
        const result = usePayFlowStore.getState().updateTransactionStatus(tx.id, 'SETTLED', 'poll');
        if (result.ok) {
          toast({
            tone: 'success',
            title: 'Status poll: payment settled',
            detail: 'Simulated poll returned SETTLED.',
            lines: [
              { label: 'UTR', value: result.tx.utr },
              { label: 'Correlation', value: result.tx.correlationId },
            ],
          });
        }
      });
    }
  }, [transactions]);

  useEffect(() => () => cancelAllPendingTimers(), []);
}
