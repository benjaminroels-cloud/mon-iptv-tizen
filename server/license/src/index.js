/*
 * Licence « IPTV Box » (version publique) : Cloudflare Worker gratuit + Stripe Checkout.
 * Aucune clé dans le code : STRIPE_SECRET_KEY (et STRIPE_WEBHOOK_SECRET) sont des secrets du Worker.
 *
 * Parcours : la TV affiche un QR code (/qr?d=CODE) → le téléphone ouvre /buy?d=CODE → paiement Stripe
 * → la TV interroge /status?d=CODE toutes les 5 s et se débloque.
 * Réinstallation : /restore avec l'e-mail d'achat ET le code de récupération remis à l'achat (l'e-mail seul ne suffit pas).
 * Essai gratuit : /trial enregistre la date de premier lancement par identifiant d'appareil (effacer les données ne le relance pas).
 * Remboursement / litige Stripe : /stripe-webhook retire la licence.
 *
 * KV LIC :
 *   pend:<code>  → [ids de sessions Checkout]  (en attente, 2 jours)
 *   lic:<code>   → { at, email, session, rk }   (appareil débloqué)
 *   mail:<email> → [codes]                      (appareils de cet acheteur, MAX_DEVICES au plus)
 *   rk:<email>   → code de récupération
 *   pi:<payment_intent> → code                  (pour retirer la licence en cas de remboursement)
 *   trial:<hash appareil> → { start }
 */
import qrcode from 'qrcode-generator';

const MAX_DEVICES = 2;
const LEGAL = 'https://moniptv.github.io/legal.html';
const CODE_RE = /^[A-Z2-9]{8}$/; // code appareil généré par la TV (sans 0/O/1/I)
const HW_RE = /^[0-9a-f]{64}$/;  // empreinte de l'appareil (SHA-256 hex, calculée par l'APK)
const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
// Origines autorisées à appeler le Worker depuis une page : l'appli (WebViewAssetLoader) et le site. Les pages /buy, /merci sont ouvertes par navigation.
const ORIGINS = ['https://appassets.androidplatform.net', 'https://moniptv.github.io'];

function makeResponders(req) {
  const o = req.headers.get('Origin');
  const cors = { 'Cache-Control': 'no-store' };
  if (o && ORIGINS.indexOf(o) >= 0) { cors['Access-Control-Allow-Origin'] = o; cors['Vary'] = 'Origin'; }
  return {
    json: (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { ...cors, 'Content-Type': 'application/json' } }),
    html: (body, status = 200) => new Response(
      '<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
      '<title>IPTV Box</title><body style="font:18px system-ui,sans-serif;max-width:520px;margin:40px auto;padding:0 16px;text-align:center">' +
      body + '</body></html>', { status, headers: { ...cors, 'Content-Type': 'text/html; charset=utf-8' } }),
    text: (s, status = 200) => new Response(s, { status, headers: cors }),
    cors
  };
}

async function stripe(env, method, path, params) {
  const r = await fetch('https://api.stripe.com/v1/' + path, {
    method,
    headers: { Authorization: 'Bearer ' + env.STRIPE_SECRET_KEY, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: params ? new URLSearchParams(params).toString() : undefined
  });
  const o = await r.json();
  if (!r.ok) throw new Error((o.error && o.error.message) || 'Stripe ' + r.status);
  return o;
}

async function getJson(env, key, dflt) {
  const v = await env.LIC.get(key);
  return v ? JSON.parse(v) : dflt;
}

// Limitation de débit (liaisons Cloudflare « ratelimit » RL et RL_STRICT) ; absente en test local : pas de limite
async function limited(env, binding, key) {
  const b = env[binding];
  if (!b || !b.limit) return false;
  try { return (await b.limit({ key })).success === false; } catch (e) { return false; }
}

function randomKey() {
  const a = new Uint8Array(12);
  crypto.getRandomValues(a);
  let s = '';
  for (let i = 0; i < 12; i++) s += ALPHA.charAt(a[i] % 32);
  return s;
}
const fmtKey = (k) => k.slice(0, 4) + '-' + k.slice(4, 8) + '-' + k.slice(8, 12);
const normKey = (k) => String(k || '').toUpperCase().replace(/[^A-Z2-9]/g, '');
function same(a, b) { // comparaison à durée constante
  a = String(a); b = String(b);
  let d = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) d |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return d === 0;
}

// Débloque <code> pour <email> si l'acheteur a encore une place ; renvoie le code de récupération ou '' si plus de place
async function grant(env, code, email, session, pi) {
  const have = await getJson(env, 'lic:' + code, null);
  if (have) return have.rk || '';
  const mail = email ? String(email).toLowerCase() : '';
  const codes = mail ? await getJson(env, 'mail:' + mail, []) : [];
  if (mail && codes.length >= MAX_DEVICES && codes.indexOf(code) < 0) return '';
  let rk = mail ? (await env.LIC.get('rk:' + mail)) || '' : '';
  if (!rk) { rk = randomKey(); if (mail) await env.LIC.put('rk:' + mail, rk); }
  await env.LIC.put('lic:' + code, JSON.stringify({ at: Date.now(), email: mail, session, rk }));
  if (pi) await env.LIC.put('pi:' + pi, code);
  if (mail && codes.indexOf(code) < 0) { codes.push(code); await env.LIC.put('mail:' + mail, JSON.stringify(codes)); }
  return rk;
}

// Retire la licence d'un appareil (remboursement, litige)
async function revoke(env, code) {
  const lic = await getJson(env, 'lic:' + code, null);
  await env.LIC.delete('lic:' + code);
  if (lic && lic.email) {
    const codes = (await getJson(env, 'mail:' + lic.email, [])).filter((c) => c !== code);
    await env.LIC.put('mail:' + lic.email, JSON.stringify(codes));
  }
}

// Signature Stripe-Signature : t=<horodatage>,v1=<HMAC-SHA256 de « t.corps »>, tolérance 5 minutes
async function webhookOk(env, header, raw) {
  if (!env.STRIPE_WEBHOOK_SECRET || !header) return false;
  const parts = {};
  String(header).split(',').forEach((p) => { const i = p.indexOf('='); if (i > 0) (parts[p.slice(0, i)] = parts[p.slice(0, i)] || []).push(p.slice(i + 1)); });
  const t = (parts.t || [])[0];
  if (!t || Math.abs(Date.now() / 1000 - Number(t)) > 300) return false;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(env.STRIPE_WEBHOOK_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(t + '.' + raw)));
  let hex = '';
  mac.forEach((b) => { hex += b.toString(16).padStart(2, '0'); });
  return (parts.v1 || []).some((v) => same(v, hex));
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const { json, html, text, cors } = makeResponders(req);
    const ip = req.headers.get('CF-Connecting-IP') || 'local';
    const code = (url.searchParams.get('d') || '').toUpperCase();
    try {
      if (url.pathname === '/') return text('IPTV Box licence');

      // Stripe : remboursement ou litige → la licence est retirée
      if (url.pathname === '/stripe-webhook' && req.method === 'POST') {
        const raw = await req.text();
        if (!(await webhookOk(env, req.headers.get('Stripe-Signature'), raw))) return json({ error: 'signature' }, 400);
        const ev = JSON.parse(raw);
        const obj = (ev.data && ev.data.object) || {};
        if (ev.type === 'charge.refunded' || ev.type === 'charge.dispute.created' || ev.type === 'charge.dispute.funds_withdrawn') {
          const pi = obj.payment_intent;
          const c = pi ? await env.LIC.get('pi:' + pi) : null;
          if (c) await revoke(env, c);
        }
        return json({ ok: true });
      }

      if (await limited(env, 'RL', ip)) return json({ error: 'trop de requêtes' }, 429);

      // Essai gratuit : date de premier lancement de cet appareil (identifiant matériel haché), pas relancée par un effacement des données
      if (url.pathname === '/trial') {
        const h = (url.searchParams.get('h') || '').toLowerCase();
        if (!HW_RE.test(h)) return json({ error: 'appareil' }, 400);
        let tr = await getJson(env, 'trial:' + h, null);
        if (!tr) { tr = { start: Date.now() }; await env.LIC.put('trial:' + h, JSON.stringify(tr)); }
        return json({ start: tr.start, now: Date.now() });
      }

      // Réinstallation : déplace la licence vers le nouveau code. E-mail d'achat + code de récupération, jamais l'e-mail seul.
      if (url.pathname === '/restore' && req.method === 'POST') {
        if (!CODE_RE.test(code)) return json({ error: 'code' }, 400);
        let mail = '', key = '';
        try { const b = JSON.parse(await req.text()); mail = String(b.email || '').trim().toLowerCase(); key = normKey(b.key); } catch (e) { /* corps invalide */ }
        if (await limited(env, 'RL_STRICT', ip) || (mail && await limited(env, 'RL_STRICT', 'm:' + mail))) return json({ error: 'trop de tentatives' }, 429);
        const rk = mail ? await env.LIC.get('rk:' + mail) : null;
        const codes = mail ? await getJson(env, 'mail:' + mail, []) : [];
        // Même réponse pour « e-mail inconnu » et « mauvais code » : rien ne révèle qui est client
        if (!rk || !codes.length || !same(rk, key)) return json({ paid: false });
        if (codes.indexOf(code) >= 0) return json({ paid: true, rk: fmtKey(rk) });
        // Place libre : nouvel appareil ; sinon on remplace le plus ancien (la TV réinstallée)
        if (codes.length >= MAX_DEVICES) { const old = codes.shift(); await env.LIC.delete('lic:' + old); }
        await env.LIC.put('mail:' + mail, JSON.stringify(codes));
        await grant(env, code, mail, 'restore');
        return json({ paid: true, rk: fmtKey(rk) });
      }

      if (!CODE_RE.test(code)) return json({ error: 'code' }, 400);

      // QR code (SVG) vers la page d'achat de cet appareil
      if (url.pathname === '/qr') {
        const qr = qrcode(0, 'M');
        qr.addData(url.origin + '/buy?d=' + code);
        qr.make();
        return new Response(qr.createSvgTag({ cellSize: 8, margin: 2, scalable: true }), { headers: { ...cors, 'Content-Type': 'image/svg+xml' } });
      }

      // Page de paiement Stripe pour cet appareil
      if (url.pathname === '/buy') {
        if (await env.LIC.get('lic:' + code)) return html('<h1>✅ Déjà débloquée</h1><p>Cette TV est déjà activée.</p>');
        const s = await stripe(env, 'POST', 'checkout/sessions', {
          mode: 'payment',
          client_reference_id: code,
          'line_items[0][quantity]': '1',
          'line_items[0][price_data][currency]': 'eur',
          'line_items[0][price_data][unit_amount]': String(env.PRICE_CENTS || 600),
          'line_items[0][price_data][product_data][name]': 'IPTV Box : licence à vie (1 TV)',
          // Accès immédiat demandé, renonciation au droit de rétractation (art. VI.53, 13° CDE) : rappelé au-dessus du bouton Payer
          'custom_text[submit][message]': 'En payant, je demande l’accès immédiat à la licence et je reconnais perdre mon droit de rétractation une fois la licence activée. Conditions : ' + LEGAL,
          // Case à cocher des conditions : seulement si l'URL des conditions est renseignée dans Stripe (Paramètres → Détails publics)
          ...(env.TOS_CONSENT === '1' ? { 'consent_collection[terms_of_service]': 'required' } : {}),
          success_url: url.origin + '/merci?d=' + code,
          cancel_url: url.origin + '/annule?d=' + code,
          locale: 'fr'
        });
        const pend = await getJson(env, 'pend:' + code, []);
        pend.push(s.id);
        await env.LIC.put('pend:' + code, JSON.stringify(pend.slice(-5)), { expirationTtl: 172800 });
        return Response.redirect(s.url, 303);
      }

      if (url.pathname === '/merci') {
        const lic = await getJson(env, 'lic:' + code, null);
        const rk = lic && lic.rk ? '<p>Votre <b>code de récupération</b> (à noter : il sert à réinstaller la licence) :</p><p style="font:700 26px ui-monospace,monospace">' + fmtKey(lic.rk) + '</p>' : '';
        return html('<h1>✅ Merci !</h1><p>Le paiement est validé. La TV se débloque toute seule dans quelques secondes.</p>' + rk +
          '<p style="font-size:14px;color:#666"><a href="' + LEGAL + '">Conditions de vente et confidentialité</a></p>');
      }
      if (url.pathname === '/annule') return html('<h1>Paiement annulé</h1><p>Rien n\'a été débité. Rescannez le QR code de la TV pour recommencer.</p>');

      // La TV demande si elle est débloquée
      if (url.pathname === '/status') {
        const lic = await getJson(env, 'lic:' + code, null);
        if (lic) return json({ paid: true, rk: lic.rk ? fmtKey(lic.rk) : undefined });
        const pend = await getJson(env, 'pend:' + code, []);
        for (const id of pend) {
          const s = await stripe(env, 'GET', 'checkout/sessions/' + encodeURIComponent(id));
          if (s.payment_status === 'paid' && s.client_reference_id === code) {
            const email = s.customer_details && s.customer_details.email;
            const rk = await grant(env, code, email, s.id, s.payment_intent);
            await env.LIC.delete('pend:' + code);
            if (rk) return json({ paid: true, full: false, rk: fmtKey(rk) });
            // Déjà MAX_DEVICES appareils pour cet e-mail : le paiement est remboursé automatiquement, jamais gardé pour rien
            let refunded = false;
            if (s.payment_intent) { try { await stripe(env, 'POST', 'refunds', { payment_intent: s.payment_intent }); refunded = true; } catch (e) { /* remboursement à faire à la main */ } }
            return json({ paid: false, full: true, refunded });
          }
        }
        return json({ paid: false });
      }

      return json({ error: 'introuvable' }, 404);
    } catch (e) {
      return json({ error: String(e.message || e) }, 502);
    }
  }
};
