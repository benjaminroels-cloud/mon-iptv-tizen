(function (IPTV) {
  'use strict';
  var el = IPTV.util.el;
  var ui = IPTV.ui;
  function t(k, v) { return IPTV.i18n.t(k, v); }

  // =====================================================================
  // Licence (version publique) : QR code d'achat, vérification automatique, récupération par e-mail
  // params.onDone : appelé une fois débloquée ; params.canSkip : essai encore en cours (bouton « Continuer l'essai »)
  // =====================================================================
  var timer = null, cur = {};
  function stop() { clearInterval(timer); timer = null; }

  ui.screens.license = {
    render: function (params) {
      params = params || {};
      cur = params;
      var L = IPTV.license;
      var code = L.code();
      var status = el('p.lic-status', { text: '' });
      var done = false;

      function unlocked() {
        if (done) return;
        done = true;
        stop();
        var go = function () { if (params.onDone) params.onDone(); else ui.back(); };
        var rk = L.recoveryKey();
        if (!rk) { ui.toast(t('lic.thanks'), 5000); go(); return; }
        // Code de récupération à noter : il sert à réinstaller la licence (avec l'e-mail du paiement)
        ui.popup({ title: t('lic.thanks'), body: t('lic.rkNote', { key: rk }), buttons: [{ label: t('btn.close'), value: true, primary: true }] }).then(go, go);
      }
      function check(manual) {
        if (manual) status.textContent = t('lic.checking');
        return L.check().then(function (ok) {
          if (ok) unlocked();
          else if (manual) status.textContent = t('lic.notYet');
        }, function () { if (manual) status.textContent = t('lic.offline'); });
      }

      var qr = el('img.lic-qr', { src: L.qrUrl(), alt: '' });
      qr.addEventListener('error', function () { status.textContent = t('lic.offline'); });

      var btns = [
        ui.button(t('lic.check'), { class: 'btn primary', 'data-autofocus': '' }, function () { check(true); }),
        ui.button(t('lic.restore'), { class: 'btn' }, function () {
          ui.keyboard('', { title: t('lic.email') }).then(function (email) {
            if (!email) return;
            ui.keyboard('', { title: t('lic.recoveryKey') }).then(function (key) {
              if (!key) return;
              status.textContent = t('lic.checking');
              L.restore(email, key).then(function (ok) {
                if (ok) unlocked(); else status.textContent = t('lic.unknownEmail');
              }, function () { status.textContent = t('lic.offline'); });
            });
          });
        })
      ];
      if (params.canSkip) btns.push(ui.button(t('lic.later', { n: L.trialLeft() }), { class: 'btn' }, function () { stop(); if (params.onDone) params.onDone(); else ui.back(); }));

      stop();
      timer = setInterval(function () { check(false); }, 5000); // paiement fait sur le téléphone : déblocage tout seul

      return el('div.lic-screen', {}, [
        el('div.lic-card', {}, [
          el('div.lic-text', {}, [
            el('h1.lic-title', { text: params.canSkip ? t('lic.titleTrial', { n: L.trialLeft() }) : t('lic.titleEnd') }),
            el('p', { text: t('lic.intro', { price: t('lic.price') }) }),
            el('p.dim', { text: t('lic.how') }),
            el('p.lic-code', { text: t('lic.code', { code: code.slice(0, 4) + '-' + code.slice(4) }) }),
            el('p.lic-legal', { text: t('lic.legal') }),
            el('div.lic-btns', {}, btns),
            status
          ]),
          qr
        ])
      ]);
    },
    onHide: stop,
    // Essai terminé : Retour ne contourne pas l'écran (on quitte l'appli)
    onBack: function () {
      if (cur.canSkip) { stop(); return false; }
      IPTV.app.quit && IPTV.app.quit();
      return true;
    }
  };
})(window.IPTV);
