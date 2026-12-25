import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('the index must match the built routes and site origin', async (t) => {
  const site = await mkdtemp(join(tmpdir(), 'check-markdown-'));
  t.after(() => rm(site, { recursive: true, force: true }));
  const build = join(site, 'out');
  const generated = join(site, '.docusaurus');
  const docs = join(generated, 'docusaurus-plugin-content-docs', 'default');
  await mkdir(docs, { recursive: true });
  await mkdir(build);
  await mkdir(join(site, 'scripts'));
  await copyFile(new URL('./check-markdown.mjs', import.meta.url), join(site, 'scripts/check-markdown.mjs'));
  await writeFile(join(generated, 'docusaurus.config.mjs'), 'export default {url: "https://docs.example"};');
  for (const page of ['one', 'two']) {
    await writeFile(join(docs, page + '.json'), JSON.stringify({
      source: `@site/docs/01-${page}.mdx`, permalink: `/${page}/`,
    }));
    await writeFile(join(build, page + '.md'), page);
  }
  for (const file of ['llms-full.txt', 'llms-ctx.txt']) {
    await writeFile(join(build, file), 'example');
  }

  async function check(index) {
    await writeFile(join(build, 'llms.txt'), index);
    return spawnSync(process.execPath, ['scripts/check-markdown.mjs', 'out'], {
      cwd: site, encoding: 'utf8',
    });
  }

  const first = '- [One](https://docs.example/one.md)\n';
  const second = '- [Two](https://docs.example/two.md)\n';
  const valid = await check(first + second);
  assert.equal(valid.status, 0, valid.stderr);
  const missing = await check(first);
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /Missing Markdown route.*two\.md/);

  const wrongSite = await check(first + second.replace('docs.example', 'wrong.example'));
  assert.equal(wrongSite.status, 1);
  assert.match(wrongSite.stderr, /Expected https:\/\/docs\.example/);
});
