(function (IPTV) {
  'use strict';
  var el = IPTV.util.el;
  var ui = IPTV.ui;
  function t(k, v) { return IPTV.i18n.t(k, v); }

  var LOCK_SVG = '<svg viewBox="0 0 24 24" width="30" height="30" fill="#fff"><path d="M17 9V7a5 5 0 0 0-10 0v2H5v12h14V9zM9 7a3 3 0 0 1 6 0v2H9z"/></svg>';
  var PLUS_SVG = '<svg viewBox="0 0 24 24" width="96" height="96" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round"><path d="M12 4v16M4 12h16"/></svg>';
  var EDIT_SVG = '<svg viewBox="0 0 24 24" width="64" height="64" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>';

  function goBack() { if (!ui.back()) IPTV.app.showProfiles(); }

  // =====================================================================
  // Choix du profil
  // =====================================================================
  ui.screens.profiles = {
    render: function () {
      var manage = false;
      var list = IPTV.profiles.list();
      var last = IPTV.store.get('lastProfile');
      var tiles = el('div.prof-grid');
      var logo = el('img.prof-logo', { src: IPTV.app.remoteBase() + 'logo.png', alt: '' });
      logo.addEventListener('error', function () { logo.style.display = 'none'; });
      var root = el('div.prof-screen', {}, [
        logo,
        el('h1.prof-title', { text: t('profiles.who') }),
        tiles
      ]);
      var manageBtn = ui.button(t('profiles.manage'), { class: 'btn prof-manage' }, function () {
        manage = !manage;
        root.classList.toggle('managing', manage);
        manageBtn.textContent = t(manage ? 'profiles.done' : 'profiles.manage');
      });

      /* Profil choisi : l'avatar saute avec un anneau, le reste s'efface, une onde de couleur jaillit de l'avatar
       * et remplit l'écran ; l'accueil s'affiche dessous puis l'onde s'estompe (CSS .chosen / .leaving / .burst). */
      var leaving = false;
      function go(p, tile) {
        if (leaving) return;
        leaving = true;
        tile.classList.add('chosen');
        root.classList.add('leaving');
        // Centre de l'avatar dans le repère 1920×1080 de l'appli (le banc de dev met l'appli à l'échelle)
        var host = ui.root, hr = host.getBoundingClientRect(), k = hr.width / 1920 || 1;
        var ar = tile.querySelector('.prof-avatar').getBoundingClientRect();
        var burst = el('div.burst');
        burst.style.left = Math.round((ar.left + ar.width / 2 - hr.left) / k) + 'px';
        burst.style.top = Math.round((ar.top + ar.height / 2 - hr.top) / k) + 'px';
        host.appendChild(burst);
        setTimeout(function () { burst.classList.add('go'); }, 260);
        // L'onde remplit l'écran : la mascotte fait patienter pendant que l'accueil se prépare (catalogue, rangées)
        var wait = ui.mascotWait(t('profiles.preparing'));
        setTimeout(function () { host.appendChild(wait); }, 760);
        setTimeout(function () {
          // Deux images dessinées d'abord : la mascotte tourne déjà quand le calcul de l'accueil occupe la TV
          requestAnimationFrame(function () { requestAnimationFrame(function () {
            var started = Date.now();
            var done = function () {
              root.classList.remove('leaving'); tile.classList.remove('chosen'); leaving = false;
              // Accueil prêt : son arrivée est rejouée au moment où l'onde s'efface
              var cur = ui.current(), home = cur && cur.el;
              if (home && home.classList.contains('home')) { home.classList.remove('arrive'); void home.offsetWidth; home.classList.add('arrive'); }
              wait.classList.add('out'); burst.classList.add('out');
              setTimeout(function () {
                if (wait.parentNode) wait.parentNode.removeChild(wait);
                if (burst.parentNode) burst.parentNode.removeChild(burst);
              }, 700);
            };
            Promise.resolve(IPTV.app.enterProfile(p.id, { quiet: true })).then(function () {
              // Toujours au moins un rebond complet de la mascotte (pas d'apparition éclair)
              setTimeout(done, Math.max(0, 700 - (Date.now() - started)));
            }, done);
          }); });
        }, 900);
      }
      function enter(p, tile) {
        if (p.pin) {
          ui.pinPrompt(t('pin.enter'), { check: function (pin) { return IPTV.profiles.checkPin(p.id, pin); } }).then(function (pin) {
            if (pin !== null) go(p, tile);
          });
        } else go(p, tile);
      }

      list.forEach(function (p) {
        var b = el('button.prof-tile', { 'data-focus': '', type: 'button' }, [
          el('div.prof-avatar', { html: IPTV.avatars.get(p.avatar) }),
          p.pin ? el('div.prof-lock', { html: LOCK_SVG }) : null,
          el('div.prof-editmark', { html: EDIT_SVG }),
          el('div.prof-name', { text: p.name }),
          p.type === 'kid' ? el('div.prof-kid', { text: t('profile.kid') }) : null
        ]);
        if (p.id === last) b.setAttribute('data-autofocus', '');
        b.addEventListener('click', function () {
          if (manage) {
            ui.requireParent().then(function (ok) { if (ok) ui.show('profileEdit', { id: p.id }); });
          } else enter(p, b);
        });
        tiles.appendChild(b);
      });

      var add = el('button.prof-tile.prof-add', { 'data-focus': '', type: 'button' }, [
        el('div.prof-avatar', { html: PLUS_SVG }),
        el('div.prof-name', { text: t('profiles.add') })
      ]);
      add.addEventListener('click', function () {
        ui.requireParent().then(function (ok) { if (ok) ui.show('profileEdit', {}); });
      });
      tiles.appendChild(add);

      root.appendChild(el('div.prof-foot', {}, manageBtn));
      return root;
    },
    onBack: function () { return true; } // on ne quitte pas l'écran de choix par Retour
  };

  // =====================================================================
  // Création / modification d'un profil
  // =====================================================================
  ui.screens.profileEdit = {
    render: function (params) {
      params = params || {};
      var existing = params.id ? IPTV.profiles.get(params.id) : null;
      var n = IPTV.profiles.list().length;
      var st = {
        name: existing ? existing.name : t('profile.nameDefault', { n: n + 1 }),
        avatar: existing ? existing.avatar : IPTV.avatars.list()[n % IPTV.avatars.list().length].id,
        type: existing ? existing.type : (params.first ? 'adult' : 'adult'),
        pin: existing ? existing.pin : null,
        club: existing && existing.club ? String(existing.club) : null,
        nation: existing && existing.nation ? String(existing.nation) : null
      };

      var preview = el('div.pe-preview-img');
      var previewName = el('div.pe-preview-name');
      var nameVal = el('span.pe-val');
      var pinVal = el('span.pe-val');
      var clubVal = el('span.pe-val');
      var nationVal = el('span.pe-val');
      var avatarBtns = [];

      function paint() {
        preview.innerHTML = IPTV.avatars.get(st.avatar);
        previewName.textContent = st.name;
        nameVal.textContent = st.name;
        clubVal.textContent = ui.clubName(st.club);
        nationVal.textContent = ui.clubName(st.nation);
        pinVal.textContent = st.pin ? t('profile.pinSet') + ' ••••' : t('profile.none');
        avatarBtns.forEach(function (b) { b.classList.toggle('on', b._id === st.avatar); });
        adultBtn.classList.toggle('on', st.type === 'adult');
        kidBtn.classList.toggle('on', st.type === 'kid');
        pinClear.style.display = st.pin ? '' : 'none';
      }

      var nameRow = el('button.pe-row', { 'data-focus': '', type: 'button' }, [el('span.pe-lbl', { text: t('profile.name') }), nameVal]);
      nameRow.addEventListener('click', function () {
        ui.keyboard(st.name, { title: t('profile.name') }).then(function (v) {
          if (v !== null && String(v).trim()) { st.name = String(v).trim().slice(0, 20); paint(); }
        });
      });

      var clubRow = el('button.pe-row', { 'data-focus': '', type: 'button' }, [el('span.pe-lbl', { text: t('club.label') }), clubVal]);
      clubRow.addEventListener('click', function () {
        ui.pickClub(st.club).then(function (r) { if (r) { st.club = r.club; paint(); } IPTV.nav.focus(clubRow); });
      });

      var nationRow = el('button.pe-row', { 'data-focus': '', type: 'button' }, [el('span.pe-lbl', { text: t('club.labelNation') }), nationVal]);
      nationRow.addEventListener('click', function () {
        ui.pickClub(st.nation, '', true).then(function (r) { if (r) { st.nation = r.club; paint(); } IPTV.nav.focus(nationRow); });
      });

      var adultBtn = ui.button(t('profile.adult'), { class: 'btn pe-toggle' }, function () { st.type = 'adult'; paint(); });
      var kidBtn = ui.button(t('profile.kid'), { class: 'btn pe-toggle' }, function () { st.type = 'kid'; paint(); });
      var typeRow = el('div.pe-line', {}, [el('span.pe-lbl', { text: t('profile.type') }), adultBtn, kidBtn]);

      var pinRow = el('button.pe-row', { 'data-focus': '', type: 'button' }, [el('span.pe-lbl', { text: t('profile.pin') }), pinVal]);
      pinRow.addEventListener('click', function () {
        ui.pinPrompt(t('pin.enter')).then(function (a) {
          if (a === null) return null;
          return ui.pinPrompt(t('pin.confirm')).then(function (b) {
            if (b === null) return;
            if (a === b) { st.pin = a; paint(); } else ui.toast(t('profile.pinMismatch'));
          });
        });
      });
      var pinClear = ui.button(t('profile.pinRemove'), { class: 'btn pe-small' }, function () { st.pin = null; paint(); nav.focus(pinRow); });
      var nav = IPTV.nav;

      var grid = el('div.pe-avatars', { 'data-scroll-y': '' });
      IPTV.avatars.list().forEach(function (a) {
        var b = el('button.pe-av', { 'data-focus': '', type: 'button', html: a.svg });
        b._id = a.id;
        b.addEventListener('click', function () { st.avatar = a.id; paint(); });
        avatarBtns.push(b);
        grid.appendChild(b);
      });

      function save() {
        if (!String(st.name).trim()) { ui.toast(t('profile.nameEmpty')); return; }
        if (existing) IPTV.profiles.update(existing.id, { name: st.name, avatar: st.avatar, type: st.type, pin: st.pin, club: st.club, nation: st.nation });
        else {
          var np = IPTV.profiles.create({ name: st.name, avatar: st.avatar, type: st.type, pin: st.pin, club: st.club, nation: st.nation });
          // étape facultative : choix des goûts, puis retour là où l'on était avant la création
          ui.show('likes', { profileId: np.id, onDone: goBack }, { replace: true });
          return;
        }
        goBack();
      }

      var saveBtn = ui.button(t('profile.save'), { class: 'btn primary' }, save);
      var buttons = [saveBtn];
      if (existing) {
        buttons.push(ui.button(t('profile.delete'), { class: 'btn danger' }, function () {
          ui.popup({
            title: t('profile.delete'),
            body: t('profile.deleteConfirm', { name: existing.name }),
            buttons: [{ label: t('btn.cancel'), value: false }, { label: t('btn.delete'), value: true }]
          }).then(function (ok) {
            if (!ok) return;
            IPTV.profiles.remove(existing.id);
            goBack();
          });
        }));
      }
      if (existing) buttons.push(ui.button(t('likes.title'), { class: 'btn' }, function () { ui.show('likes', { profileId: existing.id }); }));
      buttons.push(ui.button(t('btn.cancel'), { class: 'btn' }, function () { goBack(); }));

      var root = el('div.pe-screen', {}, [
        el('h1.pe-title', { text: t(existing ? 'profiles.edit' : 'profile.new') }),
        el('div.pe-body', {}, [
          el('div.pe-preview', {}, [preview, previewName]),
          el('div.pe-form', {}, [
            nameRow, typeRow, el('div.pe-line', {}, [clubRow]), el('div.pe-line', {}, [nationRow]),
            el('div.pe-line', {}, [pinRow, pinClear]),
            el('div.pe-lbl.pe-avlbl', { text: t('profile.avatar') }),
            grid
          ])
        ]),
        el('div.pe-buttons', {}, buttons)
      ]);
      paint();
      return root;
    },
    onBack: function (/* défaut : ui.back */) {
      if (!ui.back()) IPTV.app.showProfiles();
      return true;
    }
  };
})(window.IPTV);
