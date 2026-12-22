export const months = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export function bloomGap(gaps: readonly number[]) {
  const ranges: string[] = [];
  for (let i = 0; i < gaps.length; i++) {
    const start = gaps[i]!;
    while (gaps[i + 1] === gaps[i]! + 1) i++;
    const end = gaps[i]!;
    ranges.push(
      start === end ? `in ${months[start - 1]}` : `from ${months[start - 1]} to ${months[end - 1]}`,
    );
  }
  return `Nothing blooms ${new Intl.ListFormat('en').format(ranges)}.`;
}

export function checkMessage(message: string) {
  const text = message.replace(/^warning:\s*/i, '');
  return text.charAt(0).toUpperCase() + text.slice(1) + (/[.!?]$/.test(text) ? '' : '.');
}
