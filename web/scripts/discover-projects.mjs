// Run from web/. GitHub CLI handles pagination and uses the workflow's read token.
import { execFileSync } from 'node:child_process';
import { appendFileSync, writeFileSync } from 'node:fs';

const owner = 'Suchenl';
const host = owner.toLowerCase() + '.github.io';
const output = 'public/project-pages.json';
const query = 'users/' + owner + '/repos?per_page=100&type=owner&sort=full_name';
const response = execFileSync('gh', ['api', '--paginate', query, '--jq',
  '.[] | select(.private == false and .has_pages == true) | [.owner.login, .name] | @tsv'
], {encoding: 'utf8'}).trim().split('\n').map(row => row.split('\t'));
const published = response.filter(([account]) => account === owner).map(([, name]) => name);
if (!published.some(name => name.toLowerCase() === host)) {
  throw new Error('Incomplete Pages response. Keep the current deployment.');
}
const names = [...new Set(published)].filter(name => name.toLowerCase() !== host).sort();
const snapshot = JSON.stringify(names) + '\n';
let publish = true;
if (process.argv.includes('--if-changed')) {
  const result = await fetch('https://' + host + '/project-pages.json', {
    cache: 'no-store', signal: AbortSignal.timeout(15000), redirect: 'error',
  });
  if (result.ok) publish = (await result.text()).trim() !== snapshot.trim();
  else if (result.status !== 404) throw new Error('Cannot compare Pages index: ' + result.status);
}
writeFileSync(output, snapshot);
console.log(names.length, 'public project sites.', publish ? 'Build requested.' : 'Unchanged.');
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, 'publish=' + publish + '\n');
