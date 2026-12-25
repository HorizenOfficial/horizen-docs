import * as path from 'path';
import * as fs from 'fs/promises';
import type { LoadContext, Plugin, RouteConfig } from '@docusaurus/types';
import { parse, postprocess, preprocess } from 'micromark';

function flattenRoutes(routes: RouteConfig[]): RouteConfig[] {
  return routes.flatMap((r) =>
    r.routes?.length ? flattenRoutes(r.routes) : [r]
  );
}

// Replace only Markdown destinations. Keeping the original text around the
// tokens preserves code samples, titles, query strings and fragments.
function rewriteLinks(content: string, source: string, dest: string, pages: ReadonlyMap<string, string>) {
  const events = postprocess(parse().document().write(preprocess()(content, 'utf8', true)));
  let output = '';
  let offset = 0;
  for (const [event, token] of events) {
    if (event !== 'enter' ||
        (token.type !== 'resourceDestinationString' && token.type !== 'definitionDestinationString')) {
      continue;
    }
    const start = token.start.offset;
    const href = content.slice(start, token.end.offset).split(/[?#]/, 1)[0];
    if (!/\.mdx?$/.test(href) || /^(?:\/|[a-z][a-z0-9+.-]*:)/i.test(href)) continue;

    const target = pages.get(path.posix.join(path.posix.dirname(source), href));
    if (!target || path.posix.join(path.posix.dirname(dest), href) === target) continue;

    const relative = path.posix.relative(path.posix.dirname(dest), target);
    output += content.slice(offset, start) + (relative.startsWith('../') ? relative : './' + relative);
    offset = start + href.length;
  }
  return output + content.slice(offset);
}

export default function llmsPerPagePlugin(_ctx: LoadContext): Plugin<void> {
  return {
    name: 'llms-per-page',
    async postBuild({ outDir, siteDir, routes }) {
      // Map source files to their public paths before writing any pages.
      // Docusaurus can remove numeric prefixes and apply custom slugs.
      const pages = flattenRoutes(routes).flatMap((route) => {
        const source = route.metadata?.sourceFilePath;
        const routePath = route.path.replace(/\/+$/, '');
        if (!source || !/\.mdx?$/.test(source) || !routePath) return [];
        const src = path.posix.normalize(source.replace(/\\/g, '/'));
        const destRel = routePath.replace(/^\//, '') + '.md';
        return [{ src, destRel }];
      });
      const bySource = new Map(pages.map(({ src, destRel }) => [src, destRel]));

      let count = 0;
      await Promise.all(
        pages.map(async ({ src, destRel }) => {
          const destAbs = path.join(outDir, destRel);
          const srcAbs = path.join(siteDir, src);

          try {
            const content = await fs.readFile(srcAbs, 'utf-8');
            const markdown = rewriteLinks(content, src, destRel, bySource);
            await fs.mkdir(path.dirname(destAbs), { recursive: true });
            await fs.writeFile(destAbs, markdown, 'utf-8');
            count++;
          } catch (e) {
            console.warn(`[llms-per-page] Skipped ${destRel}:`, (e as Error).message);
          }
        })
      );

      console.log(`[llms-per-page] Emitted ${count} per-page .md files.`);
      // URL pattern: /path/to/page.md mirrors HTML route /path/to/page
      // e.g. build/vela/introduction.md
      //   → https://docs.horizen.io/vela/introduction.md
    },
  };
}
