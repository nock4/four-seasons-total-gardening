import { K } from '@fstg/engine';
import { months } from '../../web/src/core/seasons';
import { toxicityAnswer } from '../../web/src/core/plants';

function punctuate(text: string) {
  return /[.!?]$/.test(text) ? text : text + '.';
}

export function checkMessage(issue: { code: string; message: string }, bloom: readonly unknown[]) {
  if (issue.code === 'W_BLOOM_GAP') {
    const gaps = K.BLOOM_SEASON.filter((m) => !bloom[m - 1]);
    const ranges: string[] = [];
    for (let i = 0; i < gaps.length; i++) {
      const start = gaps[i]!;
      while (gaps[i + 1] === gaps[i]! + 1) i++;
      const end = gaps[i]!;
      ranges.push(
        start === end
          ? `in ${months[start - 1]}`
          : `from ${months[start - 1]} to ${months[end - 1]}`,
      );
    }
    if (ranges.length) return `Nothing blooms ${new Intl.ListFormat('en').format(ranges)}.`;
  }
  const text = issue.message.replace(/^warning:\s*/i, '');
  return punctuate(text.charAt(0).toUpperCase() + text.slice(1));
}

type Safety = { common: string; toxicity: string; cautions: { text: string }[] };
export function safetyLines(plants: Safety[]) {
  const groups = new Map<string, string[]>();
  for (const { common, toxicity, cautions } of plants) {
    // Keep source notes following the standard answer and every separate caution.
    let answer = toxicity;
    if (toxicity.startsWith(toxicityAnswer(null)))
      answer = `not checked for toxicity yet${toxicity.slice(toxicityAnswer(null).length)}. Check before planting near pets or children`;
    else if (toxicity.startsWith(toxicityAnswer(true)))
      answer = `toxic${toxicity.slice(toxicityAnswer(true).length)}. Keep away from pets and children`;
    const note = [answer, ...cautions.map((c) => c.text)].map(punctuate).join(' ');
    groups.set(note, [...(groups.get(note) ?? []), common]);
  }
  return Array.from(
    groups,
    ([note, names]) => `${new Intl.ListFormat('en').format(names)}: ${note}`,
  );
}
