import { categories } from '../public/categorias.js';
import { assets } from './assets.js';

const maxPhoto = 12 * 1024 * 1024;
const formOverhead = 64 * 1024;
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const uploadIdPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const sessionName = 'rl_session';
const sessionLifetime = 8 * 60 * 60;
const encoder = new TextEncoder();
const credentialKey = 'admin/password';
const contentKey = 'site/conteudo';
const contentPhotos = { retrato: 'site/retrato', estudio: 'site/estudio' };
const defaultContent = {
  version: 'inicial',
  about: 'Sou Rodrigo Lima, fotógrafo em Cotia, São Paulo. Fotografo casamentos, famílias, gestantes e eventos, com atenção aos gestos espontâneos e aos detalhes de cada encontro.\n\nNos casamentos, meu trabalho combina fotografia documental, editorial e clássica. No estúdio, recebo famílias e gestantes para ensaios em um espaço próprio.',
  studio: 'Em Cotia, recebo famílias e gestantes para ensaios no meu estúdio, no Jardim da Glória.',
  categories,
};
const studioIllustration = 'estudio-ilustrativo.jpg';
const homePhotos = new Set(['home-janela.jpg', 'home-retrato.jpg', 'home-preto-e-branco.jpg', 'rodrigo-lima.avif', studioIllustration]);
const initialPhotos = [
  ['casamentos', 'casamentos', 'Ao lado', 'Noivos em frente a uma parede de pedra', 'rodrigolima.ph/p/DaRTqYujGIa'],
  ['familia', 'familia', 'Retrato de família', 'Família em um retrato em preto e branco no estúdio', 'studio.rodrigolima/p/Dgp0MZ0keD-'],
  ['gestantes', 'gestantes', 'À espera', 'Gestante vestida de branco em um retrato no estúdio', 'studio.rodrigolima/p/DgdOutSnJ7Q'],
  ['casamentos-externo', 'casamentos', 'A dois', 'Casal caminhando ao ar livre em preto e branco', 'rodrigolima.ph/p/DgqWpRXG0QP'],
  ['casamentos-editorial', 'casamentos', 'Editorial de casamento', 'Noivos vistos de cima em uma fotografia em preto e branco', 'rodrigolima.ph/p/DcWlDdzm1y_'],
  ['natal-em-familia', 'familia', 'Natal em família', 'Mãe levanta o bebê em frente à árvore de Natal decorada', 'studio.rodrigolima/p/DgGaYf2lgQ5'],
  ['casamento-reflexos', 'casamentos', 'Cumplicidade', 'Noivos juntos em um retrato junto à janela'],
  ['casamento-contraluz', 'casamentos', 'Luz e sombra', 'Noivo em um retrato em preto e branco com luz lateral'],
  ['casamento-retrato', 'casamentos', 'Retrato do noivo', 'Noivo de terno escuro em um retrato em preto e branco'],
].map(([name, category, title, alt, source], index) => {
  const id = `00000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`;
  return { id, category, title, alt, source: source ? `https://www.instagram.com/${source}/` : undefined, file: `/fotos/${name}.jpg`, type: 'image/jpeg', version: 'inicial', created: String(5 - index) };
});
const initialById = new Map(initialPhotos.map(photo => [photo.id, photo]));

const security = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Content-Security-Policy': "default-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self'; frame-src https://www.google.com; base-uri 'none'; object-src 'none'; form-action 'self'",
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

async function passwordHash(password, salt, pepper) {
  const input = await sign(pepper, `password:${password}`);
  const key = await crypto.subtle.importKey('raw', encoder.encode(input), 'PBKDF2', false, ['deriveBits']);
  const bytes = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: encoder.encode(salt), iterations: 100000 }, key, 256);
  return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('');
}

async function adminAccount(env) {
  const email = env.ADMIN_EMAIL?.trim().toLowerCase();
  if (email && env.ADMIN_SESSION_KEY && env.ADMIN_INITIAL_CREDENTIAL) {
    const saved = await env.PHOTOS.get(credentialKey);
    const credential = saved ? saved.customMetadata : JSON.parse(env.ADMIN_INITIAL_CREDENTIAL);
    return { email, identity: `password:${email}`, key: env.ADMIN_SESSION_KEY, credential, etag: saved?.etag, changeable: true };
  }
  if (env.PREVIEW_PASSWORD && env.PREVIEW_SESSION_KEY) {
    return { identity: 'preview', key: env.PREVIEW_SESSION_KEY, credential: { version: 'preview' }, preview: env.PREVIEW_PASSWORD };
  }
  return {};
}

async function session(request, env) {
  const admin = await adminAccount(env);
  const cookie = request.headers.get('cookie')?.match(/(?:^|;\s*)rl_session=(\d+)\.([a-f0-9]{64})(?:;|$)/);
  const active = Boolean(admin.key && cookie && Number(cookie[1]) > Date.now() && equalHash(cookie[2], await sessionSignature(admin, cookie[1])));
  return { admin, active };
}

const sessionSignature = (admin, expires) => sign(admin.key, `session:${admin.identity}:${admin.credential.version}:${expires}`);

function sessionCookie(request, value, maxAge) {
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : '';
  return `${sessionName}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure}`;
}

async function sessionRoute(request, env) {
  const { admin, active } = await session(request, env);
  if (request.method === 'GET') return json({ active, password: Boolean(admin.key), emailRequired: Boolean(admin.email), changeable: Boolean(admin.changeable), setup: env.ADMIN_SETUP_HINT });
  if (request.method === 'DELETE') return json({}, 200, { 'Set-Cookie': sessionCookie(request, '', 0) });
  if (request.method !== 'POST' || !admin.key) throw new RequestError(403, 'Acesso indisponível para esta conta.');
  const form = await readForm(request, 4096);
  const email = form.get('email');
  if (admin.email) await recordLoginAttempt(request, env, admin.key);
  if ((admin.email && (typeof email !== 'string' || email.trim().toLowerCase() !== admin.email)) || !(await validPassword(admin, form.get('password')))) throw new RequestError(401, 'E-mail ou senha incorretos.');
  return issueSession(request, admin);
}

async function recordLoginAttempt(request, env, secret) {
  const address = request.headers.get(env.ADMIN_CLIENT_IP_HEADER || 'cf-connecting-ip') || 'unknown';
  const key = `admin/login/${await sign(secret, address)}`;
  const previous = await env.PHOTOS.head(key);
  const window = 15 * 60 * 1000;
  const now = Date.now();
  const stillActive = previous && now - Number(previous.customMetadata.start) < window;
  const count = stillActive ? Number(previous.customMetadata.count) : 0;
  if (count >= 10) throw new RequestError(429, 'Muitas tentativas de acesso. Tente novamente em 15 minutos.');
  const start = stillActive ? previous.customMetadata.start : String(now);
  const onlyIf = previous ? { etagMatches: previous.etag } : { etagDoesNotMatch: '*' };
  const saved = await env.PHOTOS.put(key, crypto.randomUUID(), { customMetadata: { start, count: String(count + 1) }, onlyIf });
  if (!saved) throw new RequestError(429, 'Aguarde alguns segundos e tente novamente.');
}

async function validPassword(admin, password) {
  if (typeof password !== 'string' || !password || password.length > 256) return false;
  if (admin.preview) return equalHash(await sign(admin.key, password), await sign(admin.key, admin.preview));
  return equalHash(await passwordHash(password, admin.credential.salt, admin.key), admin.credential.hash);
}

async function issueSession(request, admin) {
  const expires = String(Date.now() + sessionLifetime * 1000);
  const value = `${expires}.${await sessionSignature(admin, expires)}`;
  return json({ active: true }, 200, { 'Set-Cookie': sessionCookie(request, value, sessionLifetime) });
}

async function changePassword(request, env) {
  const { admin, active } = await session(request, env);
  if (!active || !admin.changeable) throw new RequestError(401, 'Entre no painel para continuar.');
  const form = await readForm(request, 4096);
  const current = form.get('current');
  const next = form.get('next');
  if (!(await validPassword(admin, current))) throw new RequestError(401, 'Senha atual incorreta.');
  if (typeof next !== 'string' || next.length < 12 || next.length > 256 || !next.trim() || next === current) throw new RequestError(400, 'Escolha uma senha diferente, com pelo menos 12 caracteres.');
  if (next !== form.get('confirm')) throw new RequestError(400, 'A confirmação precisa ser igual à nova senha.');
  const salt = crypto.randomUUID();
  const version = crypto.randomUUID();
  const credential = { salt, version, hash: await passwordHash(next, salt, admin.key) };
  const onlyIf = admin.etag ? { etagMatches: admin.etag } : { etagDoesNotMatch: '*' };
  const saved = await env.PHOTOS.put(credentialKey, version, { customMetadata: credential, onlyIf });
  if (!saved) throw new RequestError(409, 'A senha mudou em outra sessão. Entre de novo e tente novamente.');
  return issueSession(request, { ...admin, credential });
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

async function readContent(bucket) {
  const stored = await bucket.get(contentKey);
  const saved = stored ? JSON.parse(new TextDecoder().decode(await stored.arrayBuffer())) : {};
  return { stored, content: { ...defaultContent, ...saved, categories: { ...categories, ...saved.categories } } };
}

async function writeContent(bucket, stored, content) {
  const onlyIf = stored ? { etagMatches: stored.etag } : { etagDoesNotMatch: '*' };
  const saved = await bucket.put(contentKey, JSON.stringify({ ...content, version: crypto.randomUUID() }), { onlyIf });
  if (!saved) throw new RequestError(409, 'O conteúdo foi alterado. Atualize o painel e tente novamente.');
}

function requireContentVersion(form, content) {
  if (form.get('version') !== content.version) throw new RequestError(409, 'O conteúdo foi alterado. Atualize o painel e tente novamente.');
}

async function publicContent(bucket, uploadLimit = maxPhoto) {
  const [{ content }, portrait, studio] = await Promise.all([
    readContent(bucket), bucket.head(contentPhotos.retrato), bucket.head(contentPhotos.estudio),
  ]);
  return {
    ...content,
    uploadLimit,
    portraitPhoto: portrait ? `/conteudo/retrato?v=${portrait.customMetadata.version}` : '/destaques/rodrigo-lima.avif',
    studioPhoto: studio ? `/conteudo/estudio?v=${studio.customMetadata.version}` : `/destaques/${studioIllustration}`,
    studioPhotoIllustrative: !studio,
  };
}

async function updateSiteContent(request, env, slot) {
  if (!(await session(request, env)).active) throw new RequestError(401, 'Entre no painel para continuar.');
  const bucket = env.PHOTOS;
  const uploadLimit = env.PHOTO_UPLOAD_LIMIT || maxPhoto;
  if (slot) {
    const form = await readForm(request, uploadLimit + formOverhead);
    const file = form.get('file');
    if (!(file instanceof Blob) || !file.size) throw new RequestError(400, 'Escolha a nova imagem.');
    if (file.size > uploadLimit) throw new RequestError(413, `A imagem deve ter até ${uploadLimit / (1024 * 1024)} MB.`);
    const bytes = new Uint8Array(await file.arrayBuffer());
    const type = imageType(bytes);
    await bucket.put(contentPhotos[slot], bytes, { customMetadata: { type, version: crypto.randomUUID() } });
  } else {
    const form = await readForm(request, 32768);
    const { stored, content } = await readContent(bucket);
    requireContentVersion(form, content);
    const about = field(form, 'about', 2000);
    const studio = field(form, 'studio', 2000);
    await writeContent(bucket, stored, { ...content, about, studio });
  }
  return json(await publicContent(bucket, uploadLimit));
}

async function updateCategory(request, env, id) {
  if (!(await session(request, env)).active) throw new RequestError(401, 'Entre no painel para continuar.');
  const form = await readForm(request, 4096);
  const { stored, content } = await readContent(env.PHOTOS);
  requireContentVersion(form, content);
  if (id && !Object.hasOwn(content.categories, id)) throw new RequestError(404, 'Categoria não encontrada.');

  const name = field(form, 'name', 50).replace(/\s+/g, ' ');
  const normalizeName = value => value.normalize('NFC').toLocaleLowerCase('pt-BR');
  const normalized = normalizeName(name);
  const taken = Object.entries(content.categories).some(([key, label]) => key !== id && normalizeName(label) === normalized);
  if (taken || normalized === 'todas') throw new RequestError(400, 'Escolha um nome diferente para a categoria.');

  const nextCategories = { ...content.categories, [id ?? crypto.randomUUID()]: name };
  await writeContent(env.PHOTOS, stored, { ...content, categories: nextCategories });
  return json(await publicContent(env.PHOTOS, env.PHOTO_UPLOAD_LIMIT), id ? 200 : 201);
}

const changed = () => new RequestError(409, 'Esta foto foi alterada. Atualize o painel e tente novamente.');

async function savePhoto(request, bucket, uploadLimit, current) {
  const form = await readForm(request, uploadLimit + formOverhead);
  if (current && form.get('version') !== current.customMetadata.version) throw changed();
  const uploadId = current ? null : form.get('uploadId');
  if (uploadId !== null && (typeof uploadId !== 'string' || !uploadIdPattern.test(uploadId))) throw new RequestError(400, 'Identificador de envio inválido.');
  const category = field(form, 'category', 50);
  const { content } = await readContent(bucket);
  if (!Object.hasOwn(content.categories, category)) throw new RequestError(400, 'Escolha uma categoria do portfólio.');
  const title = field(form, 'title', 100);
  const alt = field(form, 'alt', 160);
  const file = form.get('file');
  const replacement = file instanceof Blob && file.size > 0;
  if (!current && !replacement) throw new RequestError(400, 'Selecione a imagem que deseja publicar.');
  if (replacement && file.size > uploadLimit) throw new RequestError(413, `A imagem deve ter até ${uploadLimit / (1024 * 1024)} MB.`);
  const existing = current?.customMetadata;
  const id = existing?.id || uploadId || crypto.randomUUID();
  const version = crypto.randomUUID();
  let bytes;
  if (replacement) bytes = new Uint8Array(await file.arrayBuffer());
  else if (current.etag) bytes = new Uint8Array(await current.arrayBuffer()).subarray(36);
  else bytes = current.body;
  const type = replacement ? imageType(bytes) : existing.type;
  const meta = { id, category, title, alt, version, type, created: existing?.created || String(Date.now()) };
  if (uploadId || existing?.uploadId) meta.uploadId = uploadId || existing.uploadId;
  if (!replacement && existing?.source) meta.source = existing.source;
  // A different object body on every edit makes the storage ETag cover metadata changes too.
  const body = await new Blob([version, bytes]).arrayBuffer();
  const saved = await bucket.put(`photo/${id}`, body, {
    customMetadata: meta,
    onlyIf: current?.etag ? { etagMatches: current.etag } : { etagDoesNotMatch: '*' },
  });
  if (!saved) {
    if (uploadId) {
      const prior = (await bucket.head(`photo/${id}`))?.customMetadata;
      if (prior?.uploadId === uploadId && !prior.deleted) return json(present(prior));
    }
    throw changed();
  }
  return json(present(meta), current ? 200 : 201);
}

async function adminPhotos(request, env, id) {
  if (!(await session(request, env)).active) throw new RequestError(401, 'Entre no painel para continuar.');
  const uploadLimit = env.PHOTO_UPLOAD_LIMIT || maxPhoto;
  if (!id && request.method === 'GET') return json(await listPhotos(env.PHOTOS));
  if (!id && request.method === 'POST') return savePhoto(request, env.PHOTOS, uploadLimit);
  if (!id || !['PUT', 'DELETE'].includes(request.method)) throw new RequestError(405, 'Método indisponível.');
  const key = `photo/${id}`;
  const current = await findPhoto(env.PHOTOS, id);
  if (!current) throw new RequestError(404, 'Foto não encontrada.');
  if (request.method === 'PUT') return savePhoto(request, env.PHOTOS, uploadLimit, current);
  if (request.headers.get('if-match') !== current.customMetadata.version) throw changed();
  const onlyIf = current.etag ? { etagMatches: current.etag } : { etagDoesNotMatch: '*' };
  const deleted = await env.PHOTOS.put(key, `${crypto.randomUUID()}-`, { customMetadata: { id, deleted: '1' }, onlyIf });
  if (!deleted) throw changed();
  try { if (!initialById.has(id) && !current.customMetadata.uploadId) await env.PHOTOS.delete(key); }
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
    if (path === '/api/admin/senha' && request.method === 'POST') return changePassword(request, env);
    if (path === '/api/conteudo' && request.method === 'GET') return json(await publicContent(env.PHOTOS, env.PHOTO_UPLOAD_LIMIT));
    if (path === '/api/admin/conteudo' && request.method === 'PUT') return updateSiteContent(request, env);
    if (path === '/api/admin/categorias' && request.method === 'POST') return updateCategory(request, env);
    const category = path.match(/^\/api\/admin\/categorias\/([a-z0-9-]{1,50})$/);
    if (category && request.method === 'PUT') return updateCategory(request, env, category[1]);
    const contentPhoto = path.match(/^\/api\/admin\/conteudo\/(retrato|estudio)$/);
    if (contentPhoto && request.method === 'PUT') return updateSiteContent(request, env, contentPhoto[1]);
    const admin = path.match(/^\/api\/admin\/fotos(?:\/([^/]+))?$/);
    if (admin && (!admin[1] || uuid.test(admin[1]))) return adminPhotos(request, env, admin[1]);
    throw new RequestError(404, 'Página não encontrada.');
  }
  if (!['GET', 'HEAD'].includes(request.method)) throw new RequestError(405, 'Método indisponível.');
  const customPhoto = path.match(/^\/conteudo\/(retrato|estudio)$/);
  if (customPhoto) {
    const bucket = env.PHOTOS;
    const image = await (request.method === 'HEAD' ? bucket.head(contentPhotos[customPhoto[1]]) : bucket.get(contentPhotos[customPhoto[1]]));
    if (!image) throw new RequestError(404, 'Foto não encontrada.');
    return new Response(request.method === 'HEAD' ? null : image.body, { headers: { ...security, 'Content-Type': image.customMetadata.type, 'Cache-Control': 'no-cache' } });
  }
  const media = path.match(/^\/media\/([^/]+)$/);
  if (media && uuid.test(media[1])) {
    const item = await findPhoto(env.PHOTOS, media[1], { offset: 36 });
    if (!item) throw new RequestError(404, 'Foto não encontrada.');
    return new Response(request.method === 'HEAD' ? null : item.body, {
      headers: { ...security, 'Content-Type': item.customMetadata.type, 'Cache-Control': 'no-cache' },
    });
  }
  if (path.startsWith('/fotos/')) throw new RequestError(404, 'Foto não encontrada.');
  const featured = path.startsWith('/destaques/') && homePhotos.has(path.slice(11));
  const pages = { '/': '/index.html', '/portfolio': '/portfolio.html', '/portfolio/': '/portfolio.html', '/admin': '/admin.html' };
  const asset = assets[featured ? `/fotos/${path.slice(11)}` : pages[path] || path];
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
