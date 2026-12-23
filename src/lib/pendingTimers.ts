const timers = new Map<string, ReturnType<typeof setTimeout>>();

export function hasPendingTimer(id: string): boolean {
  return timers.has(id);
}

export function cancelPendingTimer(id: string): void {
  const t = timers.get(id);
  if (t !== undefined) {
    clearTimeout(t);
    timers.delete(id);
  }
}

export function schedulePendingTimer(id: string, delayMs: number, onFire: () => void): void {
  cancelPendingTimer(id);
  const t = setTimeout(() => {
    timers.delete(id);
    onFire();
  }, delayMs);
  timers.set(id, t);
}

export function cancelAllPendingTimers(): void {
  for (const t of timers.values()) clearTimeout(t);
  timers.clear();
}
