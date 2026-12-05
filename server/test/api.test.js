import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const dir = await mkdtemp(path.join(os.tmpdir(), 'docpilot-'));
process.env.DB_PATH = path.join(dir, 'db.json');
process.env.AUTH_RATE_LIMIT = '1000';

const { buildSeed } = await import('../src/seedData.js');
const { createApp } = await import('../src/app.js');
const { config } = await import('../src/config.js');
const { issueToken } = await import('../src/auth.js');
const { readDb, resetDbCache } = await import('../src/db.js');

let server;
let base;

before(async () => {
  await writeFile(process.env.DB_PATH, JSON.stringify(buildSeed()));
  server = createApp().listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => server.close());

async function call(method, url, { token, body } = {}) {
  const res = await fetch(base + url, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, body: await res.json() };
}

async function login(email) {
  const r = await call('POST', '/api/auth/login', { body: { email, password: 'test1234' } });
  assert.equal(r.status, 200);
  return r.body.token;
}

test('login works with the right password', async () => {
  const r = await call('POST', '/api/auth/login', { body: { email: 'asha@test.com', password: 'test1234' } });
  assert.equal(r.status, 200);
  assert.ok(r.body.token);
  assert.equal(r.body.user.passwordHash, undefined);
});

test('login fails with a wrong password', async () => {
  const r = await call('POST', '/api/auth/login', { body: { email: 'asha@test.com', password: 'nope123' } });
  assert.equal(r.status, 401);
});

test('file list shows only my files', async () => {
  const token = await login('asha@test.com');
  const r = await call('GET', '/api/files', { token });
  assert.equal(r.status, 200);
  assert.ok(r.body.items.every((f) => f.ownerId === 'u_asha'));
});

test('running a tool uses one credit', async () => {
  const token = await login('asha@test.com');
  const before = (await call('GET', '/api/me', { token })).body.user.credits;
  const r = await call('POST', '/api/tools/run', { token, body: { tool: 'compress', fileId: 'f_1001' } });
  assert.equal(r.status, 200);
  assert.equal(r.body.credits, before - 1);
});

test('user with 0 credits cannot run a tool', async () => {
  const token = await login('ravi@test.com');
  const r = await call('POST', '/api/tools/run', { token, body: { tool: 'compress', fileId: 'f_1003' } });
  assert.equal(r.status, 402);
  assert.equal(r.body.error, 'NO_CREDITS');
  const me = await call('GET', '/api/me', { token });
  assert.equal(me.body.user.credits, 0);
});

test('concurrent tool runs with 1 credit only succeed once', async () => {
  const token = await login('kiran@test.com');
  const [r1, r2] = await Promise.all([
    call('POST', '/api/tools/run', { token, body: { tool: 'compress', fileId: 'f_1005' } }),
    call('POST', '/api/tools/run', { token, body: { tool: 'ocr', fileId: 'f_1005' } }),
  ]);
  const statuses = [r1.status, r2.status].sort();
  assert.deepEqual(statuses, [200, 402]);
  const me = await call('GET', '/api/me', { token });
  assert.equal(me.body.user.credits, 0);
});

test('expired plan cannot run a tool without credits', async () => {
  const token = await login('neha@test.com');
  const r = await call('POST', '/api/tools/run', { token, body: { tool: 'compress', fileId: 'f_1004' } });
  assert.equal(r.status, 402);
  assert.equal(r.body.error, 'NO_CREDITS');
});

test('active plan can run a tool without losing credits', async () => {
  const token = await login('asha@test.com');
  const order = await call('POST', '/api/payments/create-order', { token, body: { pack: 'weekly' } });
  assert.equal(order.status, 201);
  const body = JSON.stringify({
    type: 'payment.captured',
    data: { orderId: order.body.order.id, paymentId: 'pay_test1' },
  });
  const sig = crypto.createHmac('sha256', config.webhookSecret).update(body).digest('hex');
  const hook = await fetch(base + '/api/payments/webhook', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-signature': sig },
    body,
  });
  assert.equal(hook.status, 200);
  const before = (await call('GET', '/api/me', { token })).body.user.credits;
  const r = await call('POST', '/api/tools/run', { token, body: { tool: 'compress', fileId: 'f_1001' } });
  assert.equal(r.status, 200);
  assert.equal(r.body.credits, before);
});

test('duplicate webhook does not grant credits twice', async () => {
  const token = await login('ravi@test.com');
  const before = (await call('GET', '/api/me', { token })).body.user.credits;
  const order = await call('POST', '/api/payments/create-order', { token, body: { pack: 'pack10' } });
  assert.equal(order.status, 201);
  const body = JSON.stringify({
    type: 'payment.captured',
    data: { orderId: order.body.order.id, paymentId: 'pay_dup1' },
  });
  const sig = crypto.createHmac('sha256', config.webhookSecret).update(body).digest('hex');
  const send = () =>
    fetch(base + '/api/payments/webhook', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-signature': sig },
      body,
    });
  assert.equal((await send()).status, 200);
  assert.equal((await send()).status, 200);
  const after = (await call('GET', '/api/me', { token })).body.user.credits;
  assert.equal(after, before + 10);
});

test('concurrent webhooks for the same order only grant credits once', async () => {
  const token = await login('ravi@test.com');
  const before = (await call('GET', '/api/me', { token })).body.user.credits;
  const order = await call('POST', '/api/payments/create-order', { token, body: { pack: 'pack10' } });
  assert.equal(order.status, 201);
  const body = JSON.stringify({
    type: 'payment.captured',
    data: { orderId: order.body.order.id, paymentId: 'pay_dup2' },
  });
  const sig = crypto.createHmac('sha256', config.webhookSecret).update(body).digest('hex');
  const send = () =>
    fetch(base + '/api/payments/webhook', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-signature': sig },
      body,
    });
  const [w1, w2] = await Promise.all([send(), send()]);
  assert.equal(w1.status, 200);
  assert.equal(w2.status, 200);
  const after = (await call('GET', '/api/me', { token })).body.user.credits;
  assert.equal(after, before + 10);
});

test('jobs history returns newest first and pages without skipping', async () => {
  const token = await login('asha@test.com');
  const p1 = await call('GET', '/api/jobs?page=1&limit=10', { token });
  const p2 = await call('GET', '/api/jobs?page=2&limit=10', { token });
  assert.equal(p1.status, 200);
  assert.equal(p2.status, 200);
  assert.equal(p1.body.items.length, 10);
  assert.equal(p1.body.items.length + p2.body.items.length, p1.body.total);
  const all = [...p1.body.items, ...p2.body.items];
  for (let i = 1; i < all.length; i++) {
    assert.ok(all[i - 1].createdAt >= all[i].createdAt);
  }
  const ids = new Set(all.map((j) => j.id));
  assert.equal(ids.size, p1.body.total);
});

test('plain base64 userId token is rejected', async () => {
  const fake = Buffer.from('u_asha').toString('base64');
  const r = await call('GET', '/api/me', { token: fake });
  assert.equal(r.status, 401);
});

test('valid signed token works', async () => {
  const token = await login('asha@test.com');
  const r = await call('GET', '/api/me', { token });
  assert.equal(r.status, 200);
  assert.equal(r.body.user.id, 'u_asha');
});

test('tampered token is rejected', async () => {
  const token = await login('asha@test.com');
  const first = token[0] === 'a' ? 'b' : 'a';
  const tampered = first + token.slice(1);
  const r = await call('GET', '/api/me', { token: tampered });
  assert.equal(r.status, 401);
});

test('expired token is rejected', async () => {
  const expired = issueToken('u_asha', -1000);
  const r = await call('GET', '/api/me', { token: expired });
  assert.equal(r.status, 401);
});

test('webhook without signature is rejected and order stays unpaid', async () => {
  const token = await login('ravi@test.com');
  const before = (await call('GET', '/api/me', { token })).body.user.credits;
  const order = await call('POST', '/api/payments/create-order', { token, body: { pack: 'pack10' } });
  assert.equal(order.status, 201);
  const body = JSON.stringify({
    type: 'payment.captured',
    data: { orderId: order.body.order.id, paymentId: 'pay_nosig' },
  });
  const bad = await fetch(base + '/api/payments/webhook', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body,
  });
  assert.equal(bad.status, 401);
  assert.equal((await bad.json()).error, 'BAD_SIGNATURE');
  const mid = (await call('GET', '/api/me', { token })).body.user.credits;
  assert.equal(mid, before);
  const sig = crypto.createHmac('sha256', config.webhookSecret).update(body).digest('hex');
  const good = await fetch(base + '/api/payments/webhook', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-signature': sig },
    body,
  });
  assert.equal(good.status, 200);
  const after = (await call('GET', '/api/me', { token })).body.user.credits;
  assert.equal(after, before + 10);
});

test('webhook with wrong signature is rejected', async () => {
  const body = JSON.stringify({
    type: 'payment.captured',
    data: { orderId: 'order_x', paymentId: 'pay_x' },
  });
  const res = await fetch(base + '/api/payments/webhook', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-signature': '0'.repeat(64) },
    body,
  });
  assert.equal(res.status, 401);
  assert.equal((await res.json()).error, 'BAD_SIGNATURE');
});

test('webhook with wrong length signature is rejected without crashing', async () => {
  const body = JSON.stringify({
    type: 'payment.captured',
    data: { orderId: 'order_x', paymentId: 'pay_x' },
  });
  const res = await fetch(base + '/api/payments/webhook', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-signature': 'short' },
    body,
  });
  assert.equal(res.status, 401);
  assert.equal((await res.json()).error, 'BAD_SIGNATURE');
});

test('user can read their own file', async () => {
  const token = await login('asha@test.com');
  const r = await call('GET', '/api/files/f_1001', { token });
  assert.equal(r.status, 200);
  assert.equal(r.body.file.id, 'f_1001');
});

test('reading another users file returns same 404 as missing file', async () => {
  const token = await login('ravi@test.com');
  const other = await call('GET', '/api/files/f_1001', { token });
  const missing = await call('GET', '/api/files/f_missing', { token });
  assert.equal(other.status, 404);
  assert.equal(missing.status, 404);
  assert.deepEqual(other.body, missing.body);
});

test('seeded users have unique 6-char referral codes', () => {
  const { users } = buildSeed();
  const codes = users.map((u) => u.referralCode);
  for (const code of codes) {
    assert.match(code, /^[A-Z0-9]{6}$/);
  }
  assert.equal(new Set(codes).size, users.length);
});

test('GET /api/me returns user referralCode', async () => {
  const token = await login('asha@test.com');
  const r = await call('GET', '/api/me', { token });
  assert.equal(r.status, 200);
  assert.match(r.body.user.referralCode, /^[A-Z0-9]{6}$/);
});

test('loading db fills missing referral codes and keeps existing ones', async () => {
  const backup = await readFile(process.env.DB_PATH, 'utf8');
  try {
    const oldDb = {
      users: [
        { id: 'u_1', name: 'One', email: 'one@test.com', credits: 3 },
        { id: 'u_2', name: 'Two', email: 'two@test.com', credits: 3, referralCode: 'KEEP99' },
      ],
      files: [],
      jobs: [],
      orders: [],
      payments: [],
    };
    await writeFile(process.env.DB_PATH, JSON.stringify(oldDb));
    resetDbCache();
    const loaded = await readDb();
    assert.match(loaded.users[0].referralCode, /^[A-Z0-9]{6}$/);
    assert.equal(loaded.users[1].referralCode, 'KEEP99');
    const saved = JSON.parse(await readFile(process.env.DB_PATH, 'utf8'));
    assert.equal(saved.users[0].referralCode, loaded.users[0].referralCode);
    assert.equal(saved.users[1].referralCode, 'KEEP99');
  } finally {
    await writeFile(process.env.DB_PATH, backup);
    resetDbCache();
  }
});

test('signup with referralCode gives new user 8 credits and referrer +5', async () => {
  const refToken = await login('asha@test.com');
  const before = (await call('GET', '/api/me', { token: refToken })).body.user;
  const r = await call('POST', '/api/auth/signup', {
    body: { name: 'New One', email: 'new1@test.com', password: 'password1', referralCode: before.referralCode },
  });
  assert.equal(r.status, 201);
  assert.equal(r.body.user.credits, 8);
  assert.match(r.body.user.referralCode, /^[A-Z0-9]{6}$/);
  const after = (await call('GET', '/api/me', { token: refToken })).body.user;
  assert.equal(after.credits, before.credits + 5);
});

test('signup with ref and lowercase code works', async () => {
  const refToken = await login('kiran@test.com');
  const before = (await call('GET', '/api/me', { token: refToken })).body.user;
  const r = await call('POST', '/api/auth/signup', {
    body: { name: 'New Two', email: 'new2@test.com', password: 'password1', ref: before.referralCode.toLowerCase() },
  });
  assert.equal(r.status, 201);
  assert.equal(r.body.user.credits, 8);
  const after = (await call('GET', '/api/me', { token: refToken })).body.user;
  assert.equal(after.credits, before.credits + 5);
});

test('signup with unknown referral code returns 400 and creates no user', async () => {
  const bad = await call('POST', '/api/auth/signup', {
    body: { name: 'Bad Ref', email: 'retry@test.com', password: 'password1', referralCode: 'NOPE99' },
  });
  assert.equal(bad.status, 400);
  assert.equal(bad.body.error, 'INVALID_REFERRAL_CODE');
  const ok = await call('POST', '/api/auth/signup', {
    body: { name: 'Retry Ok', email: 'retry@test.com', password: 'password1' },
  });
  assert.equal(ok.status, 201);
  assert.equal(ok.body.user.credits, 3);
});

test('referrer gets rewarded for at most 20 signups and concurrent 20th only rewards once', async () => {
  const host = await call('POST', '/api/auth/signup', {
    body: { name: 'Host', email: 'host@test.com', password: 'password1' },
  });
  assert.equal(host.status, 201);
  const code = host.body.user.referralCode;
  for (let i = 0; i < 19; i++) {
    const s = await call('POST', '/api/auth/signup', {
      body: { name: `Ref ${i}`, email: `ref${i}@test.com`, password: 'password1', referralCode: code },
    });
    assert.equal(s.status, 201);
  }
  const [c1, c2] = await Promise.all([
    call('POST', '/api/auth/signup', {
      body: { name: 'Race 1', email: 'race1@test.com', password: 'password1', referralCode: code },
    }),
    call('POST', '/api/auth/signup', {
      body: { name: 'Race 2', email: 'race2@test.com', password: 'password1', referralCode: code },
    }),
  ]);
  assert.equal(c1.status, 201);
  assert.equal(c2.status, 201);
  assert.equal(c1.body.user.credits, 8);
  assert.equal(c2.body.user.credits, 8);
  const me = await call('GET', '/api/me', { token: host.body.token });
  assert.equal(me.body.user.credits, 3 + 20 * 5);
  assert.equal(me.body.user.referralCount, 20);
});

test('login is rate limited after 10 requests per minute', async () => {
  const prev = config.authRateLimit;
  config.authRateLimit = 10;
  const limited = createApp().listen(0);
  await new Promise((r) => limited.once('listening', r));
  const url = `http://127.0.0.1:${limited.address().port}/api/auth/login`;
  try {
    for (let i = 0; i < 10; i++) {
      const r = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: 'asha@test.com', password: 'wrong' }),
      });
      assert.notEqual(r.status, 429);
    }
    const blocked = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'asha@test.com', password: 'wrong' }),
    });
    assert.equal(blocked.status, 429);
    assert.equal((await blocked.json()).error, 'TOO_MANY_REQUESTS');
  } finally {
    config.authRateLimit = prev;
    limited.close();
  }
});

test('signup is rate limited after 10 requests per minute', async () => {
  const prev = config.authRateLimit;
  config.authRateLimit = 10;
  const limited = createApp().listen(0);
  await new Promise((r) => limited.once('listening', r));
  const url = `http://127.0.0.1:${limited.address().port}/api/auth/signup`;
  try {
    for (let i = 0; i < 10; i++) {
      const r = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: 'Test', email: 'asha@test.com', password: 'password1' }),
      });
      assert.notEqual(r.status, 429);
    }
    const blocked = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Test', email: 'asha@test.com', password: 'password1' }),
    });
    assert.equal(blocked.status, 429);
    assert.equal((await blocked.json()).error, 'TOO_MANY_REQUESTS');
  } finally {
    config.authRateLimit = prev;
    limited.close();
  }
});

test('valid token for missing user returns 401 on /api/me and /api/tools/run', async () => {
  const token = issueToken('u_deleted');
  const me = await call('GET', '/api/me', { token });
  assert.equal(me.status, 401);
  assert.equal(me.body.error, 'UNAUTHORIZED');
  const run = await call('POST', '/api/tools/run', { token, body: { tool: 'compress', fileId: 'f_1001' } });
  assert.equal(run.status, 401);
  assert.equal(run.body.error, 'UNAUTHORIZED');
});
