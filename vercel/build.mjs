import { mkdir, writeFile } from 'node:fs/promises';
import { build } from 'esbuild';

await import('../build.mjs');

const output = '.vercel/output';
const path = `${output}/functions/site.func`;
await mkdir(path, { recursive: true });
await build({ entryPoints: ['vercel/handler.mjs'], outfile: `${path}/index.cjs`, platform: 'node', target: 'node22', format: 'cjs', bundle: true });
await writeFile(`${path}/.vc-config.json`, JSON.stringify({
  runtime: 'nodejs22.x', handler: 'index.cjs', launcherType: 'Nodejs', supportsResponseStreaming: true,
}));
await writeFile(`${output}/config.json`, JSON.stringify({
  version: 3,
  routes: [{ src: '^/(.*)$', dest: '/site?__route=/$1' }],
}));
