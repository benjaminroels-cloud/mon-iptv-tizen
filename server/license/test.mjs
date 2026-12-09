// Tests du Worker de licence avec un faux Stripe et un faux KV : node --test test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import worker from './src/index.js';

function env(extra) {
  const m = new Map();
  return {
    PRICE_CENTS: '600', STRIPE_SECRET_KEY: 'sk_test_x', STRIPE_WEBHOOK_SECRET: 'whsec_test',
    LIC: { get: async (k) => (m.has(k) ? m.get(k) : null), put: async (k, v) => { m.set(k, v); }, delete: async (k) => { m.delete(k); } },
    _m: m, ...(extra || {})
  };
}
const sessions = {}, refunds = [];
let n = 0;
globalThis.fetch = async (u, o) => {
  const path = String(u).replace('https://api.stripe.com/v1/', '');
  if (o.method === 'POST' && path === 'checkout/sessions') {
    const p = new URLSearchParams(o.body), id = 'cs_' + (++n);
    sessions[id] = { id, url: 'https://checkout.stripe.test/' + id, client_reference_id: p.get('client_reference_id'), payment_status: 'unpaid',
      payment_intent: 'pi_' + n, amount: p.get('line_items[0][price_data][unit_amount]') };
    return new Response(JSON.stringify(sessions[id]));
  }
  if (o.method === 'POST' && path === 'refunds') { refunds.push(new URLSearchParams(o.body).get('payment_intent')); return new Response('{}'); }
  const id = decodeURIComponent(path.split('/').pop());
  return new Response(JSON.stringify(sessions[id]));
};
const call = (e, p, headers) => worker.fetch(new Request('https://lic.test' + p, { headers }), e);
const restore = (e, code, email, key) => worker.fetch(new Request('https://lic.test/restore?d=' + code, { method: 'POST', body: JSON.stringify({ email, key }) }), e);
const body = async (r) => JSON.parse(await r.text());
async function buy(e, code, email) {
  const r = await call(e, '/buy?d=' + code);
  const id = r.headers.get('Location').split('/').pop();
  sessions[id].payment_status = 'paid';
  sessions[id].customer_details = { email };
  return id;
}

test('code appareil invalide refusé', async () => {
  assert.equal((await call(env(), '/status?d=abc')).status, 400);
});

test('achat → débloqué ; récupération avec e-mail + code ; 2 appareils au plus', async () => {
  const e = env();
  const r = await call(e, '/buy?d=ABCD2345');
  assert.equal(r.status, 303);
  const id = r.headers.get('Location').split('/').pop();
  assert.equal(sessions[id].amount, '600');
  assert.deepEqual(await body(await call(e, '/status?d=ABCD2345')), { paid: false });
  sessions[id].payment_status = 'paid';
  sessions[id].customer_details = { email: 'Client@Ex.com' };
  const first = await body(await call(e, '/status?d=ABCD2345'));
  assert.equal(first.paid, true);
  assert.match(first.rk, /^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  assert.equal((await body(await call(e, '/status?d=ABCD2345'))).rk, first.rk);
  // La page de remerciement montre le code de récupération
  assert.match(await (await call(e, '/merci?d=ABCD2345')).text(), new RegExp(first.rk));
  // L'e-mail seul ne suffit pas ; même réponse que pour un e-mail inconnu
  assert.deepEqual(await body(await restore(e, 'WXYZ2345', 'client@ex.com', '')), { paid: false });
  assert.deepEqual(await body(await restore(e, 'WXYZ2345', 'client@ex.com', 'AAAA-AAAA-AAAA')), { paid: false });
  assert.deepEqual(await body(await restore(e, 'WXYZ2345', 'inconnu@ex.com', first.rk)), { paid: false });
  assert.deepEqual(await body(await call(e, '/status?d=WXYZ2345')), { paid: false });
  // E-mail + code de récupération : nouvelle TV débloquée
  assert.equal((await body(await restore(e, 'WXYZ2345', 'client@ex.com', first.rk))).paid, true);
  assert.equal((await body(await call(e, '/status?d=WXYZ2345'))).paid, true);
  // 3e appareil : remplace le plus ancien
  await restore(e, 'QQQQ2345', 'client@ex.com', first.rk.toLowerCase());
  assert.deepEqual(await body(await call(e, '/status?d=ABCD2345')), { paid: false });
  assert.deepEqual(JSON.parse(e._m.get('mail:client@ex.com')), ['WXYZ2345', 'QQQQ2345']);
});

test('3e paiement du même e-mail : remboursé automatiquement', async () => {
  const e = env();
  for (const c of ['AAAA2222', 'BBBB2222']) { await buy(e, c, 'a@b.be'); assert.equal((await body(await call(e, '/status?d=' + c))).paid, true); }
  await buy(e, 'CCCC2222', 'a@b.be');
  const r = await body(await call(e, '/status?d=CCCC2222'));
  assert.deepEqual([r.paid, r.full, r.refunded], [false, true, true]);
  assert.equal(refunds.length, 1);
});

test('essai gratuit : même appareil → même date de début', async () => {
  const e = env(), h = 'a'.repeat(64);
  const a = await body(await call(e, '/trial?d=ABCD2345&h=' + h));
  await new Promise((r) => setTimeout(r, 5));
  const b = await body(await call(e, '/trial?d=WXYZ2345&h=' + h));
  assert.equal(a.start, b.start);
  assert.ok(b.now >= b.start);
  assert.equal((await call(e, '/trial?d=ABCD2345&h=zz')).status, 400);
});

test('webhook Stripe : signature obligatoire ; remboursement → licence retirée', async () => {
  const e = env();
  const id = await buy(e, 'ABCD2345', 'x@y.be');
  assert.equal((await body(await call(e, '/status?d=ABCD2345'))).paid, true);
  const raw = JSON.stringify({ type: 'charge.refunded', data: { object: { payment_intent: sessions[id].payment_intent } } });
  const sign = (t, secret) => crypto.createHmac('sha256', secret).update(t + '.' + raw).digest('hex');
  const post = (hdr) => worker.fetch(new Request('https://lic.test/stripe-webhook', { method: 'POST', body: raw, headers: hdr ? { 'Stripe-Signature': hdr } : {} }), e);
  const t = Math.floor(Date.now() / 1000);
  assert.equal((await post(null)).status, 400);
  assert.equal((await post('t=' + t + ',v1=' + sign(t, 'mauvais'))).status, 400);
  assert.equal((await post('t=' + (t - 4000) + ',v1=' + sign(t - 4000, 'whsec_test'))).status, 400);
  assert.equal((await post('t=' + t + ',v1=' + sign(t, 'whsec_test'))).status, 200);
  assert.deepEqual(await body(await call(e, '/status?d=ABCD2345')), { paid: false });
});

test('limitation de débit : 429 quand la liaison refuse', async () => {
  const e = env({ RL: { limit: async () => ({ success: false }) } });
  assert.equal((await call(e, '/status?d=ABCD2345')).status, 429);
});

test('CORS : seulement les origines de l\'appli', async () => {
  const e = env();
  const ok = await call(e, '/status?d=ABCD2345', { Origin: 'https://appassets.androidplatform.net' });
  assert.equal(ok.headers.get('Access-Control-Allow-Origin'), 'https://appassets.androidplatform.net');
  const bad = await call(e, '/status?d=ABCD2345', { Origin: 'https://evil.example' });
  assert.equal(bad.headers.get('Access-Control-Allow-Origin'), null);
});

test('QR code SVG', async () => {
  const r = await call(env(), '/qr?d=ABCD2345');
  assert.match(r.headers.get('Content-Type'), /svg/);
  assert.match(await r.text(), /^<svg/);
});
