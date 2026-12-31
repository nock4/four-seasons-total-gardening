import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { intake, type Issue } from '../suggestions';
async function openIssues() {
  const endpoint =
    'repos/nock4/four-seasons-total-gardening/issues?state=open&labels=plant-suggestion&per_page=100';
  const gh = spawnSync('gh', ['api', '--paginate', '--slurp', endpoint], {
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
  });
  if (gh.status === 0) return JSON.parse(gh.stdout).flat() as Issue[];
  const issues: Issue[] = [];
  for (let page = 1; ; page++) {
    const response = await fetch(`https://api.github.com/${endpoint}&page=${page}`);
    if (!response.ok) throw Error(`GitHub returned ${response.status}`);
    const batch = (await response.json()) as Issue[];
    issues.push(...batch);
    if (batch.length < 100) return issues;
  }
}
const fixture = process.argv[2];
console.log(
  intake(
    fixture ? JSON.parse(readFileSync(fixture, 'utf8')) : await openIssues(),
    process.argv[3] ?? 'regions/us-mi-se',
  ),
);
