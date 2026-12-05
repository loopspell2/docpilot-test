import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { mkdtemp, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const dir = await mkdtemp(path.join(os.tmpdir(), 'docpilot-'));
process.env.DB_PATH = path.join(dir, 'db.json');

const { buildSeed } = await import('../src/seedData.js');
const { createApp } = await import('../src/app.js');
const { config } = await import('../src/config.js');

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
