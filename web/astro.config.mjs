import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import remarkMath from 'remark-math';
import remarkKnowledgeLinks from './src/lib/remark-knowledge-links.mjs';
import rehypeKatex from 'rehype-katex';
import rehypeExternalLinks from './src/lib/rehype-external-links.mjs';

// User GitHub Pages site (https://suchenl.github.io) serves from root, so base is '/'.
export default defineConfig({
  site: 'https://suchenl.github.io',
  base: '/',
  integrations: [
    // The old /reading route now redirects to Research and stays out of the sitemap.
    sitemap({ filter: (page) => !page.includes('/reading') }),
    {
      name: 'manyworlds-aliases',
      hooks: {
        async 'astro:build:done'({ dir }) {
          // Keep existing URLs and the display name available without JavaScript.
          // The 404 page normalizes all other variations in case and whitespace.
          const title = 'Many Worlds';
          const [first, last] = title.split(' ');
          const redirect = await readFile(new URL('manyworlds/index.html', dir));
          const aliases = [
            title, title.toLowerCase(), title.toUpperCase(),
            first.toLowerCase() + last, first + last.toLowerCase(), (first + last).toUpperCase(),
          ];
          for (const alias of aliases) {
            const folder = new URL(alias + '/', dir);
            const file = new URL('index.html', folder);
            if (await mkdir(folder, { recursive: true })) {
              await writeFile(file, redirect, { flag: 'wx' });
            }
            if (!(await readFile(file)).equals(redirect)) {
              throw new Error('Unexpected content at /' + alias + '/');
            }
          }
        },
      },
    },
  ],
  markdown: {
    shikiConfig: { theme: 'github-dark' },
    remarkPlugins: [remarkMath, remarkKnowledgeLinks],
    rehypePlugins: [rehypeKatex, rehypeExternalLinks],
  },
});
