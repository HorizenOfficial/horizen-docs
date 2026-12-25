import { readFile, readdir } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import config from '../.docusaurus/docusaurus.config.mjs';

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

// Use the docs plugin's build metadata so a page missing from both LLM
// outputs still fails the check. Generated category pages have no source.
const docs = new URL('../.docusaurus/docusaurus-plugin-content-docs/default/', import.meta.url);
const expected = new Set();
for (const file of await readdir(docs)) {
  if (!file.endsWith('.json')) continue;
  const { source, permalink, draft } = JSON.parse(await readFile(new URL(file, docs), 'utf8'));
  if (draft || !/\.mdx?$/.test(source) || !permalink || permalink === '/') continue;
  expected.add(decodeURIComponent(permalink.replace(/\/+$/, '') + '.md'));
}
if (expected.size === 0) {
  throw new Error('No published Markdown routes in the Docusaurus build');
}

// The index and the per-page Markdown files come from separate plugins.
const index = await readOutput('llms.txt');
await readOutput('llms-full.txt');
await readOutput('llms-ctx.txt');

const origin = new URL(config.url).origin;
const pages = new Set();
for (const [, href] of index.matchAll(/^- \[.*?\]\((https?:\/\/[^\s]+?\.md)\)/gm)) {
  const url = new URL(href);
  if (url.origin !== origin) {
    throw new Error(`Expected ${origin} in llms.txt, found ${href}`);
  }
  const page = decodeURIComponent(url.pathname);
  if (!expected.has(page)) {
    throw new Error(`Unknown Markdown route in llms.txt: ${page}`);
  }
  pages.add(page);
}

if (pages.size === 0) {
  throw new Error('No Markdown pages listed in llms.txt');
}
for (const page of expected) {
  if (!pages.has(page)) {
    throw new Error(`Missing Markdown route in llms.txt: ${page}`);
  }
  await readOutput(page.slice(1));
}
console.log(`Verified the three LLM discovery files and ${pages.size} Markdown pages.`);
