import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const sessions = new Map();
const loginAttempts = new Map();
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const LOGIN_WINDOW_MS = 5 * 60 * 1000;
const MAX_LOGIN_ATTEMPTS = 6;

function generatePassword() {
  const alphabet = 'abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(14);
  let out = '';
  for (const b of bytes) out += alphabet[b % alphabet.length];
  return out;
}

export function loadAdminPassword(dataDir) {
  const env = process.env.ADMIN_PASSWORD;
  if (env && env.trim()) return env.trim();

  const file = path.join(dataDir, 'admin-password.txt');
  if (fs.existsSync(file)) {
    const value = fs.readFileSync(file, 'utf8').trim();
    if (value) return value;
  }

  const generated = generatePassword();
  fs.mkdirSync(dataDir, { recursive: true });
  fs.writeFileSync(file, generated + '\n', { encoding: 'utf8', mode: 0o600 });
  console.log('');
  console.log('  ┌────────────────────────────────────────────────────────────┐');
  console.log('  │  Пароль администратора создан автоматически                │');
  console.log('  │  Файл: data/admin-password.txt                             │');
  console.log('  │  Задайте ADMIN_PASSWORD, чтобы использовать свой пароль.   │');
  console.log('  └────────────────────────────────────────────────────────────┘');
  console.log('');
  return generated;
}

function safeEqual(a, b) {
  const left = Buffer.from(String(a));
  const right = Buffer.from(String(b));
  if (left.length !== right.length) {
    crypto.timingSafeEqual(left, left);
    return false;
  }
  return crypto.timingSafeEqual(left, right);
}

export function checkLoginRate(ip) {
  const now = Date.now();
  const attempts = (loginAttempts.get(ip) || []).filter(t => now - t < LOGIN_WINDOW_MS);
  if (attempts.length >= MAX_LOGIN_ATTEMPTS) {
    loginAttempts.set(ip, attempts);
    return false;
  }
  attempts.push(now);
  loginAttempts.set(ip, attempts);
  return true;
}

export function clearLoginRate(ip) {
  loginAttempts.delete(ip);
}

export function verifyPassword(password, expected) {
  if (typeof password !== 'string' || !password) return false;
  return safeEqual(password, expected);
}

export function createSession() {
  const token = crypto.randomBytes(32).toString('base64url');
  const expiresAt = Date.now() + SESSION_TTL_MS;
  sessions.set(token, { expiresAt, createdAt: Date.now() });
  return { token, expiresAt, maxAge: Math.floor(SESSION_TTL_MS / 1000) };
}

export function destroySession(token) {
  if (token) sessions.delete(token);
}

function parseCookies(header) {
  const out = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const value = part.slice(idx + 1).trim();
    if (key) out[key] = decodeURIComponent(value);
  }
  return out;
}

export function getSession(req) {
  const token = parseCookies(req.headers.cookie).brand_admin;
  if (!token) return null;
  const session = sessions.get(token);
  if (!session) return null;
  if (session.expiresAt < Date.now()) {
    sessions.delete(token);
    return null;
  }
  return { token, ...session };
}

export function sessionCookie(token, maxAge, secure) {
  const parts = [
    'brand_admin=' + encodeURIComponent(token),
    'Path=/',
    'HttpOnly',
    'SameSite=Strict',
    'Max-Age=' + maxAge
  ];
  if (secure) parts.push('Secure');
  return parts.join('; ');
}

export function clearSessionCookie(secure) {
  return sessionCookie('', 0, secure);
}

export function isSecureRequest(req) {
  return Boolean(req.socket && req.socket.encrypted) || String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https';
}

export function sameOrigin(req) {
  const origin = req.headers.origin;
  if (origin) {
    try {
      const parsed = new URL(origin);
      if (parsed.host !== req.headers.host) return false;
    } catch {
      return false;
    }
  }
  const site = req.headers['sec-fetch-site'];
  if (site && site !== 'same-origin' && site !== 'none') return false;
  return true;
}

export function clientIp(req) {
  const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return forwarded || (req.socket && req.socket.remoteAddress) || 'unknown';
}
