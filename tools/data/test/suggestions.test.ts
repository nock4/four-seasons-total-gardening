import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { it, expect } from 'vitest';
import { intake } from '../src/suggestions';
it('stages citation-only drafts once, never pack edits', () => {
  const root = mkdtempSync(join(tmpdir(), 'suggestions-'));
  try {
    mkdirSync(join(root, 'dossiers'));
    for (const f of ['species', 'cultivated', 'dossiers/dossiers'])
      writeFileSync(
        join(root, f + '.json'),
        f === 'species'
          ? '[]'
          : f === 'cultivated'
            ? '[{"commonName":"Existing"}]'
            : '[{"Test species":{}}]',
      );
    const issues = ['New', 'Existing', 'Test species', 'New'].map((commonName, i) => ({
      number: i,
      body:
        '### Plant record\n```json\n' +
        JSON.stringify({
          id: 'user:one',
          commonName,
          kind: 'flower',
          height: 1,
          spread: 1,
          light: ['full'],
          water: ['medium'],
          soil: [],
          bloomMonths: [],
          bloomColour: '#111111',
          sources: [{ url: 'https://example.org', accessed: '2026-01-01' }],
        }) +
        '\n```',
    }));
    issues.push({ number: 12, body: '{}' });
    const files = intake(issues, root);
    expect(files).toHaveLength(1);
    const d = JSON.parse(readFileSync(files[0]!, 'utf8'));
    expect(d.status).toBe('suggested');
    expect(d.sources[0].use).toBe('citation-only');
    expect(d.height).toBeUndefined();
    expect(intake(issues, root)).toEqual([]);
    expect(readFileSync(join(root, 'species.json'), 'utf8')).toBe('[]');
  } finally {
    rmSync(root, { recursive: true });
  }
});
