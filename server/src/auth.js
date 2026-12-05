import crypto from 'node:crypto';
import { config } from './config.js';

const REF_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

export function newReferralCode(used = new Set()) {
  let code;
  do {
    code = '';
    for (let i = 0; i < 6; i++) {
      code += REF_CHARS[crypto.randomInt(REF_CHARS.length)];
    }
  } while (used.has(code));
  used.add(code);
  return code;
}

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 32).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password, stored) {
  const [salt, hash] = String(stored).split(':');
  if (!salt || !hash) return false;
  const check = crypto.scryptSync(password, salt, 32);
  return crypto.timingSafeEqual(check, Buffer.from(hash, 'hex'));
}

export function issueToken(userId, ttlMs = 7 * 24 * 60 * 60 * 1000) {
  const body = Buffer.from(JSON.stringify({ userId, exp: Date.now() + ttlMs })).toString('base64url');
  const sig = crypto.createHmac('sha256', config.tokenSecret).update(body).digest('base64url');
  return `${body}.${sig}`;
}

export function requireAuth(req, res, next) {
  const header = req.get('authorization') || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'UNAUTHORIZED' });

  const parts = token.split('.');
  if (parts.length !== 2) return res.status(401).json({ error: 'UNAUTHORIZED' });
  const [body, sig] = parts;

  const expected = crypto.createHmac('sha256', config.tokenSecret).update(body).digest();
  const given = Buffer.from(sig, 'base64url');
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) {
    return res.status(401).json({ error: 'UNAUTHORIZED' });
  }

  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (typeof payload.userId !== 'string' || typeof payload.exp !== 'number' || payload.exp <= Date.now()) {
      return res.status(401).json({ error: 'UNAUTHORIZED' });
    }
    req.userId = payload.userId;
    next();
  } catch {
    return res.status(401).json({ error: 'UNAUTHORIZED' });
  }
}
