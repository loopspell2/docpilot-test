import express from 'express';
import crypto from 'node:crypto';
import { readDb, writeDb, newId } from './db.js';
import { hashPassword, verifyPassword, issueToken, requireAuth, newReferralCode } from './auth.js';
import { PACKS, DAY_MS, isPlanActive } from './plans.js';
import { config } from './config.js';

export const TOOLS = ['compress', 'merge', 'split', 'ocr', 'convert'];
const FREE_CREDITS_ON_SIGNUP = 3;

function publicUser(user) {
  const { passwordHash, ...rest } = user;
  return { ...rest, planActive: isPlanActive(user) };
}

// Pretend to do the real file work (compress, OCR ...). Takes a little time.
function processFile(tool, file) {
  return new Promise((resolve) => setTimeout(() => resolve({ tool, fileId: file.id }), 300));
}

function rateLimit() {
  const hits = new Map();
  return (req, res, next) => {
    const limit = config.authRateLimit;
    if (!limit) return next();
    const now = Date.now();
    for (const [key, entry] of hits) {
      if (entry.resetAt <= now) hits.delete(key);
    }
    const ip = req.ip || 'unknown';
    const entry = hits.get(ip);
    if (!entry) {
      hits.set(ip, { count: 1, resetAt: now + 60_000 });
      return next();
    }
    if (entry.count >= limit) {
      return res.status(429).json({ error: 'TOO_MANY_REQUESTS' });
    }
    entry.count += 1;
    next();
  };
}

export function createApp() {
  const app = express();
  let lock = Promise.resolve();

  // Webhook needs the raw body to check the signature.
  app.use('/api/payments/webhook', express.raw({ type: '*/*' }));
  app.use(express.json());

  app.get('/api/health', (req, res) => res.json({ ok: true }));

  // ---------- Auth ----------
  app.post('/api/auth/signup', rateLimit(), async (req, res) => {
    const { name, email, password, referralCode, ref } = req.body || {};
    if (!name || !email || !password) return res.status(400).json({ error: 'MISSING_FIELDS' });
    if (String(password).length < 6) return res.status(400).json({ error: 'WEAK_PASSWORD' });

    const rawCode = referralCode ?? ref;
    const code = rawCode ? String(rawCode).trim().toUpperCase() : '';

    const run = lock.then(async () => {
      const db = await readDb();
      const cleanEmail = String(email).trim().toLowerCase();
      if (db.users.some((u) => u.email === cleanEmail)) {
        return { status: 409, body: { error: 'EMAIL_TAKEN' } };
      }

      let referrer = null;
      if (code) {
        referrer = db.users.find((u) => u.referralCode === code);
        if (!referrer) {
          return { status: 400, body: { error: 'INVALID_REFERRAL_CODE' } };
        }
      }

      const used = new Set(db.users.map((u) => u.referralCode).filter(Boolean));
      const user = {
        id: newId('u'),
        name: String(name).trim(),
        email: cleanEmail,
        passwordHash: hashPassword(String(password)),
        credits: FREE_CREDITS_ON_SIGNUP + (referrer ? 5 : 0),
        plan: null,
        planExpiresAt: null,
        referralCode: newReferralCode(used),
        referredBy: referrer ? referrer.id : null,
        referralCount: 0,
        createdAt: Date.now(),
      };
      if (referrer && (referrer.referralCount || 0) < 20) {
        referrer.credits += 5;
        referrer.referralCount = (referrer.referralCount || 0) + 1;
      }
      db.users.push(user);
      await writeDb(db);
      return { status: 201, body: { token: issueToken(user.id), user: publicUser(user) } };
    });
    lock = run.catch(() => {});
    const result = await run;
    res.status(result.status).json(result.body);
  });

  app.post('/api/auth/login', rateLimit(), async (req, res) => {
    const { email, password } = req.body || {};
    const db = await readDb();
    const user = db.users.find((u) => u.email === String(email || '').trim().toLowerCase());
    if (!user || !verifyPassword(String(password || ''), user.passwordHash)) {
      return res.status(401).json({ error: 'INVALID_LOGIN' });
    }
    res.json({ token: issueToken(user.id), user: publicUser(user) });
  });

  app.get('/api/me', requireAuth, async (req, res) => {
    const db = await readDb();
    const user = db.users.find((u) => u.id === req.userId);
    if (!user) return res.status(401).json({ error: 'UNAUTHORIZED' });
    res.json({ user: publicUser(user) });
  });

  // ---------- Files ----------
  app.get('/api/files', requireAuth, async (req, res) => {
    const db = await readDb();
    res.json({ items: db.files.filter((f) => f.ownerId === req.userId) });
  });

  app.get('/api/files/:id', requireAuth, async (req, res) => {
    const db = await readDb();
    const file = db.files.find((f) => f.id === req.params.id && f.ownerId === req.userId);
    if (!file) return res.status(404).json({ error: 'FILE_NOT_FOUND' });
    res.json({ file });
  });

  // ---------- Tools ----------
  app.post('/api/tools/run', requireAuth, async (req, res) => {
    const { tool, fileId } = req.body || {};
    if (!TOOLS.includes(tool)) return res.status(400).json({ error: 'UNKNOWN_TOOL' });

    const db = await readDb();
    const user = db.users.find((u) => u.id === req.userId);
    if (!user) return res.status(401).json({ error: 'UNAUTHORIZED' });
    const file = db.files.find((f) => f.id === fileId && f.ownerId === user.id);
    if (!file) return res.status(404).json({ error: 'FILE_NOT_FOUND' });

    const unlimited = isPlanActive(user);
    if (!unlimited && user.credits <= 0) {
      return res.status(402).json({ error: 'NO_CREDITS' });
    }

    await processFile(tool, file);

    const run = lock.then(async () => {
      const freshDb = await readDb();
      const freshUser = freshDb.users.find((u) => u.id === req.userId);
      if (!freshUser) return { status: 401, error: 'UNAUTHORIZED' };
      const isUnlimited = isPlanActive(freshUser);
      if (!isUnlimited && freshUser.credits <= 0) {
        return { status: 402, error: 'NO_CREDITS' };
      }
      if (!isUnlimited) freshUser.credits -= 1;
      const job = {
        id: newId('j'),
        userId: freshUser.id,
        fileId: file.id,
        tool,
        status: 'done',
        usedCredit: !isUnlimited,
        createdAt: Date.now(),
      };
      freshDb.jobs.push(job);
      await writeDb(freshDb);
      return { job, credits: freshUser.credits };
    });
    lock = run.catch(() => {});
    const result = await run;
    if (result.error) return res.status(result.status).json({ error: result.error });
    res.json(result);
  });

  app.get('/api/jobs', requireAuth, async (req, res) => {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 10));
    const db = await readDb();
    const all = db.jobs
      .filter((j) => j.userId === req.userId)
      .sort((a, b) => b.createdAt - a.createdAt);
    const items = all.slice((page - 1) * limit, page * limit);
    res.json({ items, page, limit, total: all.length });
  });

  // ---------- Payments ----------
  app.get('/api/packs', (req, res) => res.json({ packs: PACKS }));

  app.post('/api/payments/create-order', requireAuth, async (req, res) => {
    const { pack } = req.body || {};
    if (!PACKS[pack]) return res.status(400).json({ error: 'UNKNOWN_PACK' });
    const db = await readDb();
    const order = {
      id: newId('order'),
      userId: req.userId,
      pack,
      amount: PACKS[pack].price,
      status: 'created',
      createdAt: Date.now(),
    };
    db.orders.push(order);
    await writeDb(db);
    res.status(201).json({ order });
  });

  // Called by the payment gateway (server to server), not by our app.
  app.post('/api/payments/webhook', async (req, res) => {
    const raw = Buffer.isBuffer(req.body) ? req.body : Buffer.from('');
    const signature = req.get('x-signature') || '';
    const expected = crypto.createHmac('sha256', config.webhookSecret).update(raw).digest('hex');
    const a = Buffer.from(signature, 'utf8');
    const b = Buffer.from(expected, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return res.status(401).json({ error: 'BAD_SIGNATURE' });
    }

    let event;
    try {
      event = JSON.parse(raw.toString('utf8'));
    } catch {
      return res.status(400).json({ error: 'BAD_JSON' });
    }
    if (event.type !== 'payment.captured') return res.json({ ok: true, ignored: true });

    const { orderId, paymentId } = event.data || {};
    const run = lock.then(async () => {
      const db = await readDb();
      const order = db.orders.find((o) => o.id === orderId);
      if (!order) return { status: 404, body: { error: 'ORDER_NOT_FOUND' } };
      if (order.status === 'paid') return { status: 200, body: { ok: true } };

      const user = db.users.find((u) => u.id === order.userId);
      const pack = PACKS[order.pack];
      if (pack.credits) user.credits += pack.credits;
      if (pack.days) {
        user.plan = order.pack;
        user.planExpiresAt = Date.now() + pack.days * DAY_MS;
      }
      order.status = 'paid';
      order.paymentId = paymentId;
      db.payments.push({ id: paymentId, orderId, amount: order.amount, at: Date.now() });
      await writeDb(db);
      return { status: 200, body: { ok: true } };
    });
    lock = run.catch(() => {});
    const result = await run;
    res.status(result.status).json(result.body);
  });

  app.use((err, req, res, next) => {
    console.error(err);
    res.status(500).json({ error: 'SERVER_ERROR' });
  });

  return app;
}
