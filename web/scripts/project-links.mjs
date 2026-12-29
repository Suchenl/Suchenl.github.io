import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const key = name => name.replace(/[\s_-]/g, '').toLowerCase();

// Exact paths always belong to their site. Never choose between ambiguous names.
export function projectIndex(names, reserved = []) {
  const blocked = new Set(reserved.map(key));
  const index = new Map();
  for (const name of new Set(names)) {
    if (typeof name !== 'string' || !/^[a-z0-9][a-z0-9._-]*$/i.test(name)) continue;
    const id = key(name);
    if (blocked.has(id)) continue;
    if (index.has(id)) {
      console.warn('Ambiguous project paths, skipping aliases:', index.get(id), name);
      index.delete(id);
      blocked.add(id);
    } else {
      index.set(id, name);
    }
  }
  return [...index.entries()].sort(([a], [b]) => a.localeCompare(b));
}

export function siteProjects(root = process.cwd()) {
  const assets = join(root, 'public');
  const projects = JSON.parse(readFileSync(join(assets, 'project-pages.json'), 'utf8'));
  const reserved = readdirSync(join(root, 'src/pages')).map(name => name.split('.')[0]);
  for (const entry of readdirSync(assets, { withFileTypes: true })) {
    if (entry.isDirectory() && existsSync(join(assets, entry.name, 'index.html'))) {
      projects.push(entry.name);
    } else {
      reserved.push(entry.name);
    }
  }
  return projectIndex(projects, reserved);
}

// Static entries let shared links work without script execution. All other
// spellings are matched by the same index in the site's custom 404 page.
export function aliasesFor(name) {
  const words = name.replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/([a-zA-Z])([0-9])/g, '$1 $2').split(/[\s_-]+/).filter(Boolean);
  const title = words.map(word => word[0].toUpperCase() + word.slice(1));
  const compact = title.join('');
  const aliases = new Set([name.toLowerCase(), name.toUpperCase(),
    compact[0].toLowerCase() + compact.slice(1), compact[0] + compact.slice(1).toLowerCase()]);
  for (const separator of ['', ' ', '-', '_']) {
    const spelling = title.join(separator);
    aliases.add(spelling);
    aliases.add(spelling.toLowerCase());
    aliases.add(spelling.toUpperCase());
  }
  aliases.delete(name);
  return aliases;
}

export function redirectPage(name) {
  const target = 'https://suchenl.github.io/' + name + '/';
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${name}</title>
  <link rel="canonical" href="${target}">
  <script>location.replace("${target}" + location.search + location.hash);</script>
  <noscript><meta http-equiv="refresh" content="0; url=${target}"></noscript>
</head>
<body><a href="${target}">Open ${name}</a></body>
</html>\n`;
}

export async function writeProjectAliases(dir) {
  const existing = new Set(readdirSync(dir).map(name => name.toLowerCase()));
  for (const [, project] of siteProjects()) {
    const html = redirectPage(project);
    for (const alias of aliasesFor(project)) {
      if (existing.has(alias.toLowerCase())) continue;
      const folder = new URL(alias + '/', dir);
      const file = new URL('index.html', folder);
      // On case-insensitive disks two spellings can refer to the same file.
      if (await mkdir(folder, { recursive: true })) {
        await writeFile(file, html, { flag: 'wx' });
      }
      if (await readFile(file, 'utf8') !== html) throw new Error('Conflicting page at /' + alias);
    }
  }
}
