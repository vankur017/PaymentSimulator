function maskDigits(value: string): string {
  return value.replace(/\d(?=(?:\D*\d){4})/g, 'X');
}

function maskVpa(vpa: string): string {
  const at = vpa.lastIndexOf('@');
  const user = vpa.slice(0, at);
  const handle = vpa.slice(at + 1);
  const visible = user.slice(0, 2);
  const hidden = '•'.repeat(Math.max(2, Math.min(6, user.length - visible.length)));
  return `${visible}${hidden}@${handle}`;
}

export function maskRef(ref: string): string {
  if (ref.includes('@')) return maskVpa(ref);
  if (ref.includes(' / ')) {
    const [account, ifsc] = ref.split(' / ');
    return `${maskDigits(account)} / ${ifsc}`;
  }
  return maskDigits(ref);
}

export function displayRef(ref: string, maskPii: boolean): string {
  return maskPii ? maskRef(ref) : ref;
}
