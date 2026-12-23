const IST = 'Asia/Kolkata';

const shortFmt = new Intl.DateTimeFormat('en-IN', {
  timeZone: IST,
  day: '2-digit',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

const fullFmt = new Intl.DateTimeFormat('en-IN', {
  timeZone: IST,
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
});

const isoDateFmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: IST,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function formatIst(iso: string): string {
  return shortFmt.format(new Date(iso));
}

export function formatIstFull(iso: string): string {
  return `${fullFmt.format(new Date(iso))} IST`;
}

export function istDateIso(iso: string): string {
  return isoDateFmt.format(new Date(iso));
}

export function settlementBatchFor(iso: string): string {
  return `STL-${istDateIso(iso).replace(/-/g, '')}`;
}

export function todayStamp(): string {
  return istDateIso(new Date().toISOString()).replace(/-/g, '');
}
