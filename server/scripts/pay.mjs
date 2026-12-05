// Pretends to be the payment gateway: sends a signed "payment.captured"
// webhook for an order, the same way the real gateway does.
//
//   npm run pay -- <orderId>            send once
//   npm run pay -- <orderId> --times 2  send the same event twice
//                                       (real gateways retry when they don't get a fast reply)
import crypto from 'node:crypto';
import { config } from '../src/config.js';

const args = process.argv.slice(2);
const orderId = args.find((a) => !a.startsWith('--'));
const timesIdx = args.indexOf('--times');
const times = timesIdx >= 0 ? Number(args[timesIdx + 1]) || 1 : 1;
const base = process.env.API_URL || `http://localhost:${config.port}`;

if (!orderId) {
  console.log('Usage: npm run pay -- <orderId> [--times 2]');
  process.exit(1);
}

const body = JSON.stringify({
  type: 'payment.captured',
  data: { orderId, paymentId: `pay_${crypto.randomBytes(5).toString('hex')}` },
});
const signature = crypto.createHmac('sha256', config.webhookSecret).update(body).digest('hex');

for (let i = 1; i <= times; i++) {
  const res = await fetch(`${base}/api/payments/webhook`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-signature': signature },
    body,
  });
  console.log(`Webhook #${i}: ${res.status}`, await res.text());
}
