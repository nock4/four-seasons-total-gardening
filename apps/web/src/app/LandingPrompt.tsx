import { COMMAND_SHAPES } from '../core/ai';

/** Share Ask AI's command examples, never a project, saved preferences or site data. */
export function landingPrompt() {
  const root = 'https://four-seasons-total-gardening.pages.dev/';
  const examples = COMMAND_SHAPES.split('\n').filter((line) =>
    /^\{"type":"(addBed|placePlant|drawDrift|fillMatrix|scatter)"/.test(line),
  );
  return `Help me plan a Michigan native garden. Read ${root}llms.txt first, especially “Open this plan”. Ask me about sun, soil, bed size and goals before designing. Use plant IDs from ${root}data/us-mi-se/plants.json. Flag hazards and treat unknown safety as not checked.

Then reply with an “Open this plan” link (${root}#/plan?v=1&d=…) for a new garden, using the encoding in the guide. Include at least one addBed, use metres and omit revision. Use only these command shapes:
${examples.join('\n')}`;
}
