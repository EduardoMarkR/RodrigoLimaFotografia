import { createServer } from 'node:http';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';

await import('./build.mjs');
const { default: worker } = await import('./dist/server/index.js');
const port = Number(process.env.PORT || 4173);
const origin = `http://127.0.0.1:${port}`;
const directory = process.env.PHOTO_DIRECTORY || fileURLToPath(new URL('.local/fotos/', import.meta.url));
mkdirSync(directory, { recursive: true });

const objectPath = key => join(directory, `${key.split('/').at(-1)}.photo`);

function readObject(key) {
  let payload;
  try { payload = readFileSync(objectPath(key)); }
  catch (error) { if (error.code === 'ENOENT') return null; throw error; }
  const headerEnd = payload.indexOf(10);
  const { etag, customMetadata } = JSON.parse(payload.subarray(0, headerEnd));
  return { etag, customMetadata, data: payload.subarray(headerEnd + 1) };
}

const photos = {
  async list() {
    const objects = readdirSync(directory).filter(file => /^[a-f0-9-]{36}\.photo$/.test(file)).map(file => readObject(`photo/${file.slice(0, -6)}`)).filter(Boolean);
    return { objects, truncated: false };
  },
  async head(key) {
    return readObject(key);
  },
  async get(key, { range } = {}) {
    const item = readObject(key);
    if (!item) return null;
    const body = item.data.subarray(range?.offset || 0);
    return { ...item, body, arrayBuffer: async () => Uint8Array.from(body).buffer };
  },
  async put(key, body, { customMetadata, onlyIf }) {
    const existing = readObject(key);
    if (onlyIf?.etagDoesNotMatch === '*' && existing) return null;
    if (onlyIf?.etagMatches && existing?.etag !== onlyIf.etagMatches) return null;
    const data = Buffer.from(body);
    const etag = createHash('sha256').update(data).digest('hex');
    const payload = Buffer.concat([Buffer.from(`${JSON.stringify({ etag, customMetadata })}\n`), data]);
    const temporary = join(directory, `${randomUUID()}.tmp`);
    writeFileSync(temporary, payload);
    renameSync(temporary, objectPath(key));
    return { etag, customMetadata };
  },
  async delete(key) {
    try { unlinkSync(objectPath(key)); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
  },
};

const env = {
  PHOTOS: photos,
  PREVIEW_PASSWORD: process.env.PREVIEW_PASSWORD,
  PREVIEW_SESSION_KEY: randomBytes(32).toString('hex'),
};

const server = createServer(async (incoming, outgoing) => {
  try {
    const method = incoming.method;
    const body = ['GET', 'HEAD'].includes(method) ? undefined : Readable.toWeb(incoming);
    const request = new Request(`${origin}${incoming.url}`, { method, headers: incoming.headers, body, duplex: 'half' });
    const response = await worker.fetch(request, env);
    outgoing.writeHead(response.status, Object.fromEntries(response.headers));
    if (response.body) Readable.fromWeb(response.body).pipe(outgoing);
    else outgoing.end();
  } catch (error) {
    console.error(error.message);
    outgoing.writeHead(500).end();
  }
});

server.listen(port, '127.0.0.1', () => console.log(`Local: ${origin}`));
