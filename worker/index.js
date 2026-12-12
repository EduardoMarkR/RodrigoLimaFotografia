import { categories } from '../public/categorias.js';
import { assets } from './assets.js';

const maxPhoto = 12 * 1024 * 1024;
const maxForm = maxPhoto + 64 * 1024;
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const sessionName = 'rl_session';
const sessionLifetime = 8 * 60 * 60;
const encoder = new TextEncoder();
const initialPhotos = [
  ['casamentos', 'casamentos', 'Ao lado', 'Noivos em frente a uma parede de pedra', 'rodrigolima.ph/p/DaRTqYujGIa'],
  ['familia', 'familia', 'Retrato de família', 'Família em um retrato em preto e branco no estúdio', 'studio.rodrigolima/p/Dgp0MZ0keD-'],
  ['gestantes', 'gestantes', 'À espera', 'Gestante vestida de branco em um retrato no estúdio', 'studio.rodrigolima/p/DgdOutSnJ7Q'],
  ['casamentos-externo', 'casamentos', 'A dois', 'Casal caminhando ao ar livre em preto e branco', 'rodrigolima.ph/p/DgqWpRXG0QP'],
  ['casamentos-editorial', 'casamentos', 'Editorial de casamento', 'Noivos vistos de cima em uma fotografia em preto e branco', 'rodrigolima.ph/p/DcWlDdzm1y_'],
  ['natal-em-familia', 'familia', 'Natal em família', 'Mãe levanta o bebê em frente à árvore de Natal decorada', 'studio.rodrigolima/p/DgGaYf2lgQ5'],
].map(([name, category, title, alt, source], index) => {
  const id = `00000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`;
  return { id, category, title, alt, source: `https://www.instagram.com/${source}/`, file: `/fotos/${name}.jpg`, type: 'image/jpeg', version: 'inicial', created: String(5 - index) };
});
const initialById = new Map(initialPhotos.map(photo => [photo.id, photo]));

const security = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Content-Security-Policy': "default-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self'; base-uri 'none'; object-src 'none'; form-action 'self'",
};

function json(body, status = 200, headers = {}) {
  return Response.json(body, { status, headers: { ...security, 'Cache-Control': 'no-store', ...headers } });
}

class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function readForm(request, limit) {
  if (Number(request.headers.get('content-length')) > limit) throw new RequestError(413, 'O arquivo é grande demais.');
  if (!request.body) throw new RequestError(400, 'Formulário inválido.');
  let total = 0;
  const reader = request.body.getReader();
  const chunks = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > limit) {
      await reader.cancel();
      throw new RequestError(413, 'O arquivo é grande demais.');
    }
    chunks.push(value);
  }
  try {
    return await new Response(new Blob(chunks), { headers: { 'Content-Type': request.headers.get('content-type') || '' } }).formData();
  } catch {
    throw new RequestError(400, 'Formulário inválido.');
  }
}

async function sign(secret, value) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const bytes = new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(value)));
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}

function equalHash(left, right) {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index++) difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  return difference === 0;
}

async function session(request, env) {
  const account = env.ADMIN_EMAIL?.trim().toLowerCase();
  const email = account && request.headers.get('oai-authenticated-user-email')?.trim().toLowerCase();
  const accountActive = Boolean(email && email === account && request.headers.get('oai-authenticated-user-id'));
  const password = Boolean(env.PREVIEW_PASSWORD && env.PREVIEW_SESSION_KEY);
  const cookie = request.headers.get('cookie')?.match(/(?:^|;\s*)rl_session=(\d+)\.([a-f0-9]{64})(?:;|$)/);
  const passwordActive = Boolean(password && cookie && Number(cookie[1]) > Date.now() && equalHash(cookie[2], await sign(env.PREVIEW_SESSION_KEY, cookie[1])));
  return { account: Boolean(account), password, active: accountActive || passwordActive, accountActive, denied: Boolean(email && !accountActive) };
}

function sessionCookie(request, value, maxAge) {
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : '';
  return `${sessionName}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure}`;
}

async function sessionRoute(request, env) {
  const state = await session(request, env);
  if (request.method === 'GET') return json(state);
  if (request.method === 'DELETE') return json({ signOut: state.accountActive }, 200, { 'Set-Cookie': sessionCookie(request, '', 0) });
  if (request.method !== 'POST' || !state.password) throw new RequestError(405, 'Método indisponível.');
  const password = (await readForm(request, 4096)).get('password');
  const valid = typeof password === 'string' && equalHash(await sign(env.PREVIEW_SESSION_KEY, password), await sign(env.PREVIEW_SESSION_KEY, env.PREVIEW_PASSWORD));
  if (!valid) throw new RequestError(401, 'Senha incorreta.');
  const expires = String(Date.now() + sessionLifetime * 1000);
  const value = `${expires}.${await sign(env.PREVIEW_SESSION_KEY, expires)}`;
  return json({ active: true }, 200, { 'Set-Cookie': sessionCookie(request, value, sessionLifetime) });
}

function present(meta) {
  const { id, title, alt, category, version, source } = meta;
  return { id, title, alt, category, version, source, url: `/media/${id}?v=${version}` };
}

async function listPhotos(bucket) {
  const photos = new Map(initialById);
  let cursor;
  do {
    const page = await bucket.list({ prefix: 'photo/', include: ['customMetadata'], cursor });
    for (const item of page.objects) {
      const meta = item.customMetadata;
      if (!meta?.id) continue;
      if (meta.deleted) photos.delete(meta.id);
      else photos.set(meta.id, meta);
    }
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return [...photos.values()].sort((left, right) => Number(right.created) - Number(left.created) || right.id.localeCompare(left.id)).map(present);
}

async function findPhoto(bucket, id, range) {
  const stored = await bucket.get(`photo/${id}`, range ? { range } : undefined);
  if (stored) return stored.customMetadata?.deleted ? null : stored;
  const original = initialById.get(id);
  return original ? { customMetadata: original, body: assets[original.file].body } : null;
}

function imageType(bytes) {
  const signature = [...bytes.subarray(0, 12)];
  if (bytes.length > 4 && signature[0] === 255 && signature[1] === 216 && signature[2] === 255 && bytes.at(-2) === 255 && bytes.at(-1) === 217) return 'image/jpeg';
  if (bytes.length > 32 && [137, 80, 78, 71, 13, 10, 26, 10].every((byte, index) => signature[index] === byte)) return 'image/png';
  if (bytes.length > 16 && String.fromCharCode(...signature.slice(0, 4)) === 'RIFF' && String.fromCharCode(...signature.slice(8)) === 'WEBP') return 'image/webp';
  throw new RequestError(400, 'Selecione uma imagem válida em JPG, PNG ou WebP.');
}

function field(form, key, limit) {
  const value = form.get(key);
  if (typeof value !== 'string' || !value.trim() || value.trim().length > limit) throw new RequestError(400, 'Preencha todos os campos da foto.');
  return value.trim();
}

const changed = () => new RequestError(409, 'Esta foto foi alterada. Atualize o painel e tente novamente.');

async function savePhoto(request, bucket, current) {
  const form = await readForm(request, maxForm);
  if (current && form.get('version') !== current.customMetadata.version) throw changed();
  const category = field(form, 'category', 32);
  if (!Object.hasOwn(categories, category)) throw new RequestError(400, 'Escolha uma categoria do portfólio.');
  const title = field(form, 'title', 100);
  const alt = field(form, 'alt', 160);
  const file = form.get('file');
  const replacement = file instanceof Blob && file.size > 0;
  if (!current && !replacement) throw new RequestError(400, 'Selecione a imagem que deseja publicar.');
  if (replacement && file.size > maxPhoto) throw new RequestError(413, 'A imagem deve ter até 12 MB.');
  const existing = current?.customMetadata;
  const id = existing?.id || crypto.randomUUID();
  const version = crypto.randomUUID();
  let bytes;
  if (replacement) bytes = new Uint8Array(await file.arrayBuffer());
  else if (current.etag) bytes = new Uint8Array(await current.arrayBuffer()).subarray(36);
  else bytes = current.body;
  const type = replacement ? imageType(bytes) : existing.type;
  const meta = { id, category, title, alt, version, type, created: existing?.created || String(Date.now()) };
  if (!replacement && existing?.source) meta.source = existing.source;
  // A different object body on every edit makes the storage ETag cover metadata changes too.
  const body = await new Blob([version, bytes]).arrayBuffer();
  const saved = await bucket.put(`photo/${id}`, body, {
    customMetadata: meta,
    onlyIf: current?.etag ? { etagMatches: current.etag } : { etagDoesNotMatch: '*' },
  });
  if (!saved) throw changed();
  return json(present(meta), current ? 200 : 201);
}

async function adminPhotos(request, env, id) {
  if (!(await session(request, env)).active) throw new RequestError(401, 'Entre no painel para continuar.');
  if (!id && request.method === 'GET') return json(await listPhotos(env.PHOTOS));
  if (!id && request.method === 'POST') return savePhoto(request, env.PHOTOS);
  if (!id || !['PUT', 'DELETE'].includes(request.method)) throw new RequestError(405, 'Método indisponível.');
  const key = `photo/${id}`;
  const current = await findPhoto(env.PHOTOS, id);
  if (!current) throw new RequestError(404, 'Foto não encontrada.');
  if (request.method === 'PUT') return savePhoto(request, env.PHOTOS, current);
  if (request.headers.get('if-match') !== current.customMetadata.version) throw changed();
  const onlyIf = current.etag ? { etagMatches: current.etag } : { etagDoesNotMatch: '*' };
  const deleted = await env.PHOTOS.put(key, `${crypto.randomUUID()}-`, { customMetadata: { id, deleted: '1' }, onlyIf });
  if (!deleted) throw changed();
  try { if (!initialById.has(id)) await env.PHOTOS.delete(key); }
  catch (error) { console.error('Limpeza de registro excluído', error.message); }
  return json({ deleted: true });
}

async function route(request, env) {
  const url = new URL(request.url);
  const path = url.pathname;
  if (path.startsWith('/api/')) {
    if (!['GET', 'HEAD'].includes(request.method) && request.headers.get('origin') !== url.origin) throw new RequestError(403, 'Origem inválida.');
    if (path === '/api/fotos' && request.method === 'GET') {
      return json(await listPhotos(env.PHOTOS));
    }
    if (path === '/api/admin/sessao') return sessionRoute(request, env);
    const admin = path.match(/^\/api\/admin\/fotos(?:\/([^/]+))?$/);
    if (admin && (!admin[1] || uuid.test(admin[1]))) return adminPhotos(request, env, admin[1]);
    throw new RequestError(404, 'Página não encontrada.');
  }
  if (!['GET', 'HEAD'].includes(request.method)) throw new RequestError(405, 'Método indisponível.');
  const media = path.match(/^\/media\/([^/]+)$/);
  if (media && uuid.test(media[1])) {
    const item = await findPhoto(env.PHOTOS, media[1], { offset: 36 });
    if (!item) throw new RequestError(404, 'Foto não encontrada.');
    return new Response(request.method === 'HEAD' ? null : item.body, {
      headers: { ...security, 'Content-Type': item.customMetadata.type, 'Cache-Control': 'no-cache' },
    });
  }
  if (path.startsWith('/fotos/')) throw new RequestError(404, 'Foto não encontrada.');
  const asset = assets[path === '/' ? '/index.html' : path === '/admin' ? '/admin.html' : path];
  if (!asset) throw new RequestError(404, 'Página não encontrada.');
  return new Response(request.method === 'HEAD' ? null : asset.body, {
    headers: { ...security, 'Content-Type': asset.type, 'Cache-Control': 'no-cache' },
  });
}

export default {
  async fetch(request, env) {
    try { return await route(request, env); }
    catch (error) {
      if (error instanceof RequestError) return json({ error: error.message }, error.status);
      console.error('Falha no site', error.message);
      return json({ error: 'O serviço está temporariamente indisponível.' }, 503);
    }
  },
};
