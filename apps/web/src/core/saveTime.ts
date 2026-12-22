export function saveTime(value: string | number | undefined, now = new Date()) {
  if (value === undefined) return 'time unavailable';
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return 'time unavailable';
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const time = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(
    date,
  );
  if (date.toDateString() === now.toDateString()) return `today ${time}`;
  if (date.toDateString() === yesterday.toDateString()) return `yesterday ${time}`;
  const day = new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    year: date.getFullYear() === now.getFullYear() ? undefined : 'numeric',
  }).format(date);
  return `${day}, ${time}`;
}
