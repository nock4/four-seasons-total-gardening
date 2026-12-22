import { expect, it } from 'vitest';
import {
  driveAvailable,
  driveName,
  driveText,
  gardenName,
  matchDrive,
  sameRevision,
} from '../src/core/drive';
import { newProject } from '../src/core/projectFile';
import { makeBackdrop } from '../src/core/aerial';
import { saveTime } from '../src/core/saveTime';

it('shows local calendar days across New Year without seconds', () => {
  const now = new Date(2027, 0, 1, 0, 1);
  expect(saveTime(now.getTime(), now)).toMatch(/^today /);
  expect(saveTime(new Date(2026, 11, 31, 23, 59).toISOString(), now)).toMatch(/^yesterday /);
  const older = saveTime(new Date(2026, 11, 20, 10, 0, 33).getTime(), now);
  expect(older).toContain('2026');
  expect(older).not.toContain(':33');
  expect(saveTime(undefined)).toBe('time unavailable');
});
const p = newProject({ id: 'test-garden', name: 'Rain garden' });
const file = {
  id: 'f',
  name: driveName(p.name),
  version: '22',
  modifiedTime: '2026-03-01T00:00:00Z',
  appProperties: { garden: p.id },
};
it('matches by identity, never by display name', () => {
  expect(file.name).toBe('Rain garden.fstg.json');
  expect(gardenName(file)).toBe(p.name);
  const other = { ...file, id: 'other', appProperties: { garden: 'other' } };
  expect(matchDrive([other, file], p)).toBe(file);
  expect(matchDrive([other], p)).toBeUndefined();
  expect(matchDrive([file, other], p, other)).toBe(other);
});
it('requires a known, unchanged revision', () => {
  expect(sameRevision(file, { ...file })).toBe(true);
  for (const base of [
    undefined,
    { ...file, id: 'other' },
    { ...file, version: '23' },
    { ...file, modifiedTime: 'later' },
  ])
    expect(sameRevision(base, file)).toBe(false);
});
it.each(['aerial', 'photo'] as const)(
  'excludes %s and location unless a picture is chosen',
  (kind) => {
    const picture = { image: 'data:image/png;base64,AAAA', geo: { lat: 42.12345, lon: -83.23456 } };
    const backdrop = {
      ...makeBackdrop({
        kind,
        imageKey: 'private-key',
        widthPx: 400,
        heightPx: 400,
        mPerPx: 0.12,
        centre: [5, 4],
        credit: 'private address',
      }),
      ...picture,
    };
    const project = { ...p, site: { ...p.site, backdrop } };
    expect(JSON.parse(driveText(project))).toEqual(p);
    expect(driveText(project, picture)).toContain(picture.image);
    expect(driveText(project, picture)).not.toMatch(/42\.12345|83\.23456/);
  },
);
it('limits sign-in to configured origins', () => {
  expect(driveAvailable('http://localhost:4318', 'client')).toBe(true);
  expect(driveAvailable('http://localhost:4318', '')).toBe(false);
  expect(driveAvailable('http://localhost:4328', 'client')).toBe(false);
});
