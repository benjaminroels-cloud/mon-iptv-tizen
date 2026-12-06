/*
 * Licence « Mon IPTV » (version publique) : Cloudflare Worker gratuit + Stripe Checkout.
 * Aucune clé dans le code : STRIPE_SECRET_KEY est un secret du Worker (tableau de bord Cloudflare).
 *
 * Parcours : la TV affiche un QR code (/qr?d=CODE) → le téléphone ouvre /buy?d=CODE → paiement Stripe
 * → la TV interroge /status?d=CODE toutes les 5 s et se débloque. Réinstallation : /restore avec l'e-mail d'achat.
 *
 * KV LIC :
 *   pend:<code> → [ids de sessions Checkout]  (en attente, 2 jours)
 *   lic:<code>  → { at, email, session }      (appareil débloqué)
 *   mail:<email> → [codes]                     (appareils de cet acheteur, MAX_DEVICES au plus)
 */
import qrcode from 'qrcode-generator';

const MAX_DEVICES = 2;
const LEGAL = 'https://benjaminroels-cloud.github.io/mon-iptv-tizen/legal.html';
const CODE_RE = /^[A-Z2-9]{8}$/; // code appareil généré par la TV (sans 0/O/1/I)

const cors = { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' };
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const html = (body, status = 200) => new Response(
  '<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
  '<title>Mon IPTV</title><body style="font:18px system-ui,sans-serif;max-width:520px;margin:40px auto;padding:0 16px;text-align:center">' +
  body + '</body></html>', { status, headers: { ...cors, 'Content-Type': 'text/html; charset=utf-8' } });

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

// Débloque <code> pour <email> si l'acheteur a encore une place
async function grant(env, code, email, session) {
  if (await env.LIC.get('lic:' + code)) return true;
  const mail = email ? String(email).toLowerCase() : '';
  const codes = mail ? await getJson(env, 'mail:' + mail, []) : [];
  if (mail && codes.length >= MAX_DEVICES && codes.indexOf(code) < 0) return false;
  await env.LIC.put('lic:' + code, JSON.stringify({ at: Date.now(), email: mail, session }));
  if (mail && codes.indexOf(code) < 0) { codes.push(code); await env.LIC.put('mail:' + mail, JSON.stringify(codes)); }
  return true;
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const code = (url.searchParams.get('d') || '').toUpperCase();
    try {
      if (url.pathname === '/') return new Response('MonIPTV licence', { headers: cors });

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
          'line_items[0][price_data][product_data][name]': 'Mon IPTV : licence à vie (1 TV)',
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

      if (url.pathname === '/merci') return html('<h1>✅ Merci !</h1><p>Le paiement est validé. La TV se débloque toute seule dans quelques secondes.</p><p style="font-size:14px;color:#666"><a href="' + LEGAL + '">Conditions de vente et confidentialité</a></p>');
      if (url.pathname === '/annule') return html('<h1>Paiement annulé</h1><p>Rien n\'a été débité. Rescannez le QR code de la TV pour recommencer.</p>');

      // La TV demande si elle est débloquée
      if (url.pathname === '/status') {
        if (await env.LIC.get('lic:' + code)) return json({ paid: true });
        const pend = await getJson(env, 'pend:' + code, []);
        for (const id of pend) {
          const s = await stripe(env, 'GET', 'checkout/sessions/' + encodeURIComponent(id));
          if (s.payment_status === 'paid' && s.client_reference_id === code) {
            const email = s.customer_details && s.customer_details.email;
            const ok = await grant(env, code, email, s.id);
            await env.LIC.delete('pend:' + code);
            return json({ paid: ok, full: !ok });
          }
        }
        return json({ paid: false });
      }

      // Réinstallation : déplace la licence vers le nouveau code (e-mail utilisé à l'achat)
      if (url.pathname === '/restore' && req.method === 'POST') {
        let mail = '';
        try { mail = String(JSON.parse(await req.text()).email || '').trim().toLowerCase(); } catch (e) { /* corps invalide */ }
        const codes = mail ? await getJson(env, 'mail:' + mail, []) : [];
        if (!codes.length) return json({ paid: false, error: 'inconnu' });
        if (codes.indexOf(code) >= 0) return json({ paid: true });
        // Place libre : nouvel appareil ; sinon on remplace le plus ancien (la TV réinstallée)
        if (codes.length >= MAX_DEVICES) { const old = codes.shift(); await env.LIC.delete('lic:' + old); }
        await env.LIC.put('mail:' + mail, JSON.stringify(codes));
        await grant(env, code, mail, 'restore');
        return json({ paid: true });
      }

      return json({ error: 'introuvable' }, 404);
    } catch (e) {
      return json({ error: String(e.message || e) }, 502);
    }
  }
};
