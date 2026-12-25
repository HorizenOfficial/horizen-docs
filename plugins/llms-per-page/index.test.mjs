// Run with the same Node 24 version as the documentation build.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import llmsPerPagePlugin from './index.ts';

test('postBuild rewrites Markdown targets using public routes and preserves examples', async (t) => {
  const siteDir = await mkdtemp(join(tmpdir(), 'llms-per-page-'));
  t.after(() => rm(siteDir, { recursive: true, force: true }));
  const outDir = join(siteDir, 'build');
  const example = '[Example](./02-next.md)';
  const unchanged = [
    '[Remote](https://example.org/docs/02-next.md)',
    '[Absolute](/docs/02-next.md)',
    '[Unknown](./other.md)',
    '`' + example + '`',
    '```md', example, '```',
  ];
  const input = [
    '[Next](./02-next.md?lang=en#step "Go")',
    '[Cross-reference][ref]',
    '',
    '[ref]: <./03-more.mdx#details>',
    ...unchanged,
  ];
  await mkdir(join(siteDir, 'docs'));
  await writeFile(join(siteDir, 'docs/01-start.md'), input.join('\r\n'));
  await writeFile(join(siteDir, 'docs/02-next.md'), 'Next');
  await writeFile(join(siteDir, 'docs/03-more.mdx'), 'Details');

  await llmsPerPagePlugin({}).postBuild({
    siteDir,
    outDir,
    routes: [{ routes: [
      { path: '/guide/start', metadata: { sourceFilePath: 'docs/01-start.md' } },
      { path: '/guide/next/', metadata: { sourceFilePath: 'docs/02-next.md' } },
      { path: '/reference/details', metadata: { sourceFilePath: 'docs/03-more.mdx' } },
    ] }],
  });

  const result = await readFile(join(outDir, 'guide/start.md'), 'utf8');
  assert.equal(result, [
    '[Next](./next.md?lang=en#step "Go")',
    '[Cross-reference][ref]',
    '',
    '[ref]: <../reference/details.md#details>',
    ...unchanged,
  ].join('\r\n'));
});
