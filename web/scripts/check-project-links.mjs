import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Script, createContext } from 'node:vm';
import { aliasesFor, projectIndex, siteProjects, redirectPage } from './project-links.mjs';

// Future project, ambiguous names, an existing personal route and invalid input.
const examples = projectIndex(['TestAgent-2027', 'Twin_Robot', 'TwinRobot', 'b-log',
  'x/y', 'bad"name', '..', 'TestAgent-2027'], ['blog']);
assert.deepEqual(examples, [['testagent2027', 'TestAgent-2027']]);
assert(aliasesFor('TestAgent-2027').has('test_agent_2027'));
assert(!aliasesFor('TestAgent-2027').has('TestAgent-2027'));

const root = 'dist';
const page = readFileSync(join(root, '404.html'), 'utf8');
const script = Array.from(page.matchAll(/<script>([\s\S]*?)<\/script>/g), m => m[1])
  .find(code => code.includes('location.replace') && code.includes('new Map(projects)'));
assert(script, 'Missing project routing script in 404.html');
const route = new Script(script);
const hits = [];
const location = { pathname: '', search: '?lang=zh&ref=test', hash: '#overview',
  replace(path) { hits.push(path); } };
const context = createContext({ location });
function check(pathname, target) {
  hits.length = 0;
  location.pathname = pathname;
  route.runInContext(context);
  assert.deepEqual(hits, target ? [target + location.search + location.hash] : [], pathname);
}
const projects = siteProjects();
for (const [key, name] of projects) {
  const target = '/' + name + '/';
  check(target);
  const mixed = [...key].map((c, i) => i % 2 ? c : c.toUpperCase()).join('');
  for (const sep of ['', '-', '_', '%20', '%20_%20-', '%E3%80%80']) {
    const variant = '/' + mixed.split('').join(sep);
    check(variant, target);
    check(variant + '/', variant + '/' === target ? null : target);
  }
  check(target + 'file.pdf');
  const local = existsSync(join('public', name, 'index.html'));
  for (const alias of aliasesFor(name)) {
    if (local && alias.toLowerCase() === name.toLowerCase()) continue;
    assert.equal(readFileSync(join(root, alias, 'index.html'), 'utf8'), redirectPage(name));
  }
}
for (const path of ['/', '/blog/', '/work/', '/research/papers/', '/bad%escape', '/a%2Fb/', '//example.com/']) check(path);
console.log('PASS: project redirects, static aliases, collisions and reserved paths for', projects.length, 'sites');
