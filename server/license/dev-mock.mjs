// Banc local : le Worker de licence avec un faux Stripe et un faux KV (aucun paiement réel).
// node dev-mock.mjs [port]  →  GET /_pay?d=CODE simule le paiement de cet appareil
import http from 'node:http';
import worker from './src/index.js';

const port = +process.argv[2] || 8788;
const kv = new Map(), sessions = {};
let n = 0;
const env = {
  PRICE_CENTS: '999', STRIPE_SECRET_KEY: 'sk_test_mock',
  LIC: { get: async (k) => kv.get(k) ?? null, put: async (k, v) => { kv.set(k, v); }, delete: async (k) => { kv.delete(k); } }
};
const realFetch = globalThis.fetch;
globalThis.fetch = async (u, o = {}) => {
  if (!String(u).startsWith('https://api.stripe.com/')) return realFetch(u, o);
  const path = String(u).replace('https://api.stripe.com/v1/', '');
  if (o.method === 'POST') {
    const p = new URLSearchParams(o.body), id = 'cs_mock_' + (++n);
    sessions[id] = { id, url: 'http://localhost:' + port + '/_pay?d=' + p.get('client_reference_id'), client_reference_id: p.get('client_reference_id'), payment_status: 'unpaid' };
    return new Response(JSON.stringify(sessions[id]));
  }
  return new Response(JSON.stringify(sessions[decodeURIComponent(path.split('/').pop())]));
};

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost:' + port);
  if (url.pathname === '/_pay') {
    const d = url.searchParams.get('d');
    Object.values(sessions).forEach((s) => { if (s.client_reference_id === d) { s.payment_status = 'paid'; s.customer_details = { email: 'test@exemple.be' }; } });
    res.end('paye ' + d);
    return;
  }
  let body = '';
  for await (const c of req) body += c;
  const r = await worker.fetch(new Request(url, { method: req.method, body: req.method === 'POST' ? body : undefined }), env);
  res.writeHead(r.status, Object.fromEntries(r.headers));
  res.end(Buffer.from(await r.arrayBuffer()));
}).listen(port, () => console.log('licence (faux Stripe) : http://localhost:' + port));
