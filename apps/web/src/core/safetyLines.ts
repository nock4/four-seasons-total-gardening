import { michiganCaution } from './card';
import { toxicityAnswer } from './plants';

function punctuate(text: string) {
  return /[.!?]$/.test(text) ? text : text + '.';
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
    const note = [answer, ...cautions.map((c) => michiganCaution(c.text))].map(punctuate).join(' ');
    groups.set(note, [...(groups.get(note) ?? []), common]);
  }
  return Array.from(
    groups,
    ([note, names]) => `${new Intl.ListFormat('en').format(names)}: ${note}`,
  );
}
