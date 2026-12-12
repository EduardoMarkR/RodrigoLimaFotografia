import { createHmac, pbkdf2Sync, randomBytes, randomUUID } from 'node:crypto';

const chunks = [];
for await (const chunk of process.stdin) chunks.push(chunk);
const password = Buffer.concat(chunks).toString('utf8').replace(/\r?\n$/, '');
if (password.length < 12 || password.length > 256) throw new Error('Informe uma senha de 12 a 256 caracteres pela entrada padrão.');

const key = randomBytes(32).toString('hex');
const salt = randomUUID();
const input = createHmac('sha256', key).update(`password:${password}`).digest('hex');
const hash = pbkdf2Sync(input, salt, 100000, 32, 'sha256').toString('hex');
console.log(`ADMIN_SESSION_KEY=${key}`);
console.log(`ADMIN_INITIAL_CREDENTIAL=${JSON.stringify({ salt, hash, version: randomUUID() })}`);
