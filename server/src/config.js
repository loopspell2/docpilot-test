import crypto from 'node:crypto';
import path from 'node:path';

export const config = {
  port: Number(process.env.PORT) || 4000,
  dbPath: process.env.DB_PATH || path.resolve('data/db.json'),
  tokenSecret: process.env.TOKEN_SECRET || crypto.randomBytes(32).toString('hex'),
  webhookSecret: process.env.WEBHOOK_SECRET || crypto.randomBytes(32).toString('hex'),
  authRateLimit: process.env.AUTH_RATE_LIMIT !== undefined ? Number(process.env.AUTH_RATE_LIMIT) : 10,
};
