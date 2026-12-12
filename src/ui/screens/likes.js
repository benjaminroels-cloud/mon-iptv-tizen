(function (IPTV) {
  'use strict';
  var el = IPTV.util.el;
  var ui = IPTV.ui;
  function t(k, v) { return IPTV.i18n.t(k, v); }

  // Écran « Mes goûts » : sélection multiple (sans limite) de styles
  // params : { profileId, onDone }
  ui.screens.likes = {
    render: function (params) {
      params = params || {};
      var sel = {};
      IPTV.profiles.likes(params.profileId).forEach(function (id) { sel[id] = true; });

      var club = params.profileId ? IPTV.profiles.club(params.profileId) : null;
      var nation = params.profileId ? IPTV.profiles.nation(params.profileId) : null;
      var count = el('div.lk-count');
      var grid = el('div.lk-grid', { 'data-scroll-y': '' });

      function paintCount() {
        var n = Object.keys(sel).filter(function (k) { return sel[k]; }).length;
        count.textContent = n ? t('likes.count', { n: n }) : t('likes.none');
      }

      // Club de foot favori : enregistré avec les goûts
      var clubChip = el('button.lk-chip.lk-club', { 'data-focus': '', type: 'button' }, [
        el('span.lk-label')
      ]);
      function paintClub() {
        clubChip.querySelector('.lk-label').textContent = '⚽ ' + t('club.label') + ' : ' + ui.clubName(club);
        clubChip.classList.toggle('on', !!club);
      }
      clubChip.addEventListener('click', function () {
        ui.pickClub(club).then(function (r) { if (r) { club = r.club; paintClub(); } IPTV.nav.focus(clubChip); });
      });
      paintClub();
      grid.appendChild(clubChip);
      var nationChip = el('button.lk-chip.lk-club', { 'data-focus': '', type: 'button' }, [el('span.lk-label')]);
      function paintNation() {
        nationChip.querySelector('.lk-label').textContent = '🏳 ' + t('club.labelNation') + ' : ' + ui.clubName(nation);
        nationChip.classList.toggle('on', !!nation);
      }
      nationChip.addEventListener('click', function () {
        ui.pickClub(nation, '', true).then(function (r) { if (r) { nation = r.club; paintNation(); } IPTV.nav.focus(nationChip); });
      });
      paintNation();
      grid.appendChild(nationChip);

      IPTV.genres.list().forEach(function (g) {
        var chip = el('button.lk-chip', { 'data-focus': '', type: 'button' }, [
          el('span.lk-tick', { text: '✓' }),
          el('span.lk-label', { text: g.label })
        ]);
        chip.classList.toggle('on', !!sel[g.id]);
        chip.addEventListener('click', function () {
          sel[g.id] = !sel[g.id];
          chip.classList.toggle('on', !!sel[g.id]);
          paintCount();
        });
        grid.appendChild(chip);
      });

      function finish() {
        if (params.onDone) params.onDone(); else ui.back();
      }

      var saveBtn = ui.button(t('likes.save'), { class: 'btn primary' }, function () {
        var ids = Object.keys(sel).filter(function (k) { return sel[k]; });
        IPTV.profiles.update(params.profileId, { likes: ids, club: club, nation: nation });
        ui.toast(t('settings.saved'));
        finish();
      });

      var root = el('div.lk-screen', {}, [
        el('h1.lk-title', { text: t('likes.title') }),
        el('div.lk-hint', { text: t('likes.hint') }),
        count,
        grid,
        el('div.lk-buttons', {}, saveBtn)
      ]);
      paintCount();
      return root;
    },

    // Retour = annuler sans enregistrer
    onBack: function () {
      var cur = ui.current();
      var p = cur && cur.params;
      if (p && p.onDone) p.onDone(); else ui.back();
      return true;
    }
  };
})(window.IPTV);
