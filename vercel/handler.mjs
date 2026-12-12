import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import worker from '../dist/server/index.js';
import { createBucket } from './storage.mjs';

let runtime;

function validCredential(value) {
  try {
    const credential = JSON.parse(value);
    return typeof credential?.salt === 'string' && Boolean(credential.salt)
      && typeof credential.version === 'string' && Boolean(credential.version)
      && typeof credential.hash === 'string' && /^[0-9a-f]{64}$/.test(credential.hash);
  } catch {
    return false;
  }
}

function environment() {
  const bucket = createBucket(process.env);
  const { ADMIN_EMAIL, ADMIN_SESSION_KEY, ADMIN_INITIAL_CREDENTIAL } = process.env;
  const hasCredentials = Boolean(ADMIN_EMAIL?.trim() && ADMIN_SESSION_KEY && validCredential(ADMIN_INITIAL_CREDENTIAL));
  return {
    PHOTOS: bucket,
    PHOTO_UPLOAD_LIMIT: 4 * 1024 * 1024,
    ADMIN_CLIENT_IP_HEADER: 'x-vercel-forwarded-for',
    ADMIN_EMAIL: bucket.available && hasCredentials ? ADMIN_EMAIL : undefined,
    ADMIN_SESSION_KEY,
    ADMIN_INITIAL_CREDENTIAL,
    ADMIN_SETUP_HINT: !bucket.available ? 'storage' : !hasCredentials ? 'credentials' : undefined,
  };
}

export default async function handler(incoming, outgoing) {
  try {
    runtime ||= environment();
    const headers = new Headers(incoming.headers);
    headers.delete('oai-authenticated-user-id');
    headers.delete('oai-authenticated-user-email');
    const protocol = headers.get('x-forwarded-proto') === 'https' ? 'https' : 'http';
    const url = new URL(incoming.url, `${protocol}://${headers.get('host')}`);
    const rewritten = url.searchParams.get('__route');
    if (url.pathname === '/site' && rewritten?.startsWith('/')) url.pathname = rewritten;
    url.searchParams.delete('__route');
    const method = incoming.method;
    const body = ['GET', 'HEAD'].includes(method) ? undefined : Readable.toWeb(incoming);
    const response = await worker.fetch(new Request(url, { method, headers, body, duplex: 'half' }), runtime);
    outgoing.writeHead(response.status, Object.fromEntries(response.headers));
    if (response.body) await pipeline(Readable.fromWeb(response.body), outgoing);
    else outgoing.end();
  } catch (error) {
    console.error('Falha na função do site', error.message);
    if (outgoing.headersSent) return outgoing.destroy();
    outgoing.writeHead(503, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    outgoing.end(JSON.stringify({ error: 'O serviço está temporariamente indisponível.' }));
  }
}
