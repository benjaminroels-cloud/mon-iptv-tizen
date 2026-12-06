// Tests du Worker de licence avec un faux Stripe et un faux KV : node --test test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import worker from './src/index.js';

function env() {
  const m = new Map();
  return {
    PRICE_CENTS: '999', STRIPE_SECRET_KEY: 'sk_test_x',
    LIC: { get: async (k) => (m.has(k) ? m.get(k) : null), put: async (k, v) => { m.set(k, v); }, delete: async (k) => { m.delete(k); } },
    _m: m
  };
}
const sessions = {};
let n = 0;
globalThis.fetch = async (u, o) => {
  const path = String(u).replace('https://api.stripe.com/v1/', '');
  if (o.method === 'POST' && path === 'checkout/sessions') {
    const p = new URLSearchParams(o.body), id = 'cs_' + (++n);
    sessions[id] = { id, url: 'https://checkout.stripe.test/' + id, client_reference_id: p.get('client_reference_id'), payment_status: 'unpaid', amount: p.get('line_items[0][price_data][unit_amount]') };
    return new Response(JSON.stringify(sessions[id]));
  }
  const id = decodeURIComponent(path.split('/').pop());
  return new Response(JSON.stringify(sessions[id]));
};
const call = (e, p) => worker.fetch(new Request('https://lic.test' + p), e);
const restore = (e, code, email) => worker.fetch(new Request('https://lic.test/restore?d=' + code, { method: 'POST', body: JSON.stringify({ email }) }), e);
const body = async (r) => JSON.parse(await r.text());

test('code appareil invalide refusé', async () => {
  assert.equal((await call(env(), '/status?d=abc')).status, 400);
});

test('achat → débloqué ; réinstallation par e-mail ; 2 appareils au plus', async () => {
  const e = env();
  const r = await call(e, '/buy?d=ABCD2345');
  assert.equal(r.status, 303);
  const id = r.headers.get('Location').split('/').pop();
  assert.equal(sessions[id].amount, '999');
  assert.deepEqual(await body(await call(e, '/status?d=ABCD2345')), { paid: false });
  sessions[id].payment_status = 'paid';
  sessions[id].customer_details = { email: 'Client@Ex.com' };
  assert.deepEqual(await body(await call(e, '/status?d=ABCD2345')), { paid: true, full: false });
  assert.deepEqual(await body(await call(e, '/status?d=ABCD2345')), { paid: true });
  // Réinstallation : nouveau code, même e-mail
  assert.deepEqual(await body(await restore(e, 'WXYZ2345', 'client@ex.com')), { paid: true });
  assert.deepEqual(await body(await call(e, '/status?d=WXYZ2345')), { paid: true });
  // 3e appareil : remplace le plus ancien
  await restore(e, 'QQQQ2345', 'client@ex.com');
  assert.deepEqual(await body(await call(e, '/status?d=ABCD2345')), { paid: false });
  assert.deepEqual(JSON.parse(e._m.get('mail:client@ex.com')), ['WXYZ2345', 'QQQQ2345']);
  assert.deepEqual(await body(await restore(e, 'RRRR2345', 'inconnu@ex.com')), { paid: false, error: 'inconnu' });
});

test('QR code SVG', async () => {
  const r = await call(env(), '/qr?d=ABCD2345');
  assert.match(r.headers.get('Content-Type'), /svg/);
  assert.match(await r.text(), /^<svg/);
});
