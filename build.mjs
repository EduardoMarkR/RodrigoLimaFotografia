import { readFile, readdir, mkdir, writeFile, copyFile } from 'node:fs/promises';
import { extname } from 'node:path';

const mediaTypes = {
  '.html': 'text/html; charset=UTF-8',
  '.css': 'text/css; charset=UTF-8',
  '.js': 'text/javascript; charset=UTF-8',
  '.jpg': 'image/jpeg',
  '.avif': 'image/avif',
  '.svg': 'image/svg+xml',
};

const resolve = name => new URL(name, import.meta.url);
const modules = await readFile(resolve('worker/index.js'), 'utf8');
const categories = (await readFile(resolve('public/categorias.js'), 'utf8')).replace('export const', 'const');
const publicFiles = await readdir(resolve('public/'), { recursive: true, withFileTypes: true });
const records = [];

for (const file of publicFiles) {
  if (!file.isFile()) continue;
  const path = file.parentPath || file.path;
  const inPhotos = /[\\/]fotos$/.test(path);
  const name = `${inPhotos ? 'fotos/' : ''}${file.name}`;
  const type = mediaTypes[extname(name)];
  if (!type) throw new Error(`Tipo de arquivo não configurado: ${name}`);
  const content = await readFile(resolve(`public/${name}`));
  const body = type.startsWith('image/') ? `Uint8Array.from(atob(${JSON.stringify(content.toString('base64'))}), char => char.charCodeAt(0))` : JSON.stringify(content.toString('utf8'));
  records.push(`${JSON.stringify(`/${name}`)}: { type: ${JSON.stringify(type)}, body: ${body} }`);
}

await mkdir(resolve('dist/server/'), { recursive: true });
await mkdir(resolve('dist/.openai/'), { recursive: true });
await copyFile(resolve('.openai/hosting.json'), resolve('dist/.openai/hosting.json'));
await writeFile(resolve('dist/server/index.js'), `${categories}\nconst assets = Object.assign(Object.create(null), {\n${records.join(',\n')}\n});\n${modules.replace(/^import .*;\n/gm, '')}`);
