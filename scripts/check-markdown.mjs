import { readFile } from 'node:fs/promises';
import { resolve, sep } from 'node:path';

const output = resolve(process.argv[2] ?? 'build');

async function readOutput(name) {
  const file = resolve(output, name);
  if (!file.startsWith(output + sep)) {
    throw new Error(`Invalid output path: ${name}`);
  }
  const text = await readFile(file, 'utf8');
  if (!text.trim()) {
    throw new Error(`Empty documentation file: ${name}`);
  }
  return text;
}

// The index and the per-page Markdown files come from separate plugins.
const index = await readOutput('llms.txt');
await readOutput('llms-full.txt');
await readOutput('llms-ctx.txt');

const pages = new Set();
for (const [, href] of index.matchAll(/^- \[.*?\]\((https?:\/\/[^\s]+?\.md)\)/gm)) {
  const { pathname } = new URL(href);
  pages.add(decodeURIComponent(pathname.slice(1)));
}

if (pages.size === 0) {
  throw new Error('No Markdown pages listed in llms.txt');
}
for (const page of pages) {
  await readOutput(page);
}
console.log(`Verified the three LLM discovery files and ${pages.size} Markdown pages.`);
