import { expect, it } from 'vitest';
import { landingPrompt } from '../src/app/LandingPrompt';

it('starts a new garden from public instructions only', () => {
  const prompt = landingPrompt();
  for (const part of [
    'https://four-seasons-total-gardening.pages.dev/llms.txt',
    'sun',
    'soil',
    'size',
    'goals',
    'Open this plan',
    '/#/plan?v=1&d=',
    '"type":"addBed"',
    '"type":"scatter"',
  ])
    expect(prompt).toContain(part);
  expect(prompt).not.toMatch(/address|aerial|latitude|longitude|backdrop|\/propose|swapSpecies/i);
});
