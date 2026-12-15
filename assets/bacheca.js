/* Bacheca degli articoli: le immagini a muro, ognuna si allarga in una «bolla» sopra la pagina e si richiude
   al suo posto. Dati in assets/articoli.js, stile in assets/bacheca.css.
   Contenitore: <div class="bacheca" data-bacheca data-lang="it|en" data-base="../" [data-filters] [data-wide] [data-limit="20"]>
   Senza JavaScript resta il contenuto del contenitore (un <noscript> con i link agli articoli). */
(function () {
  'use strict';
  var DATA = window.ARTICOLI;
  var boards = [].slice.call(document.querySelectorAll('[data-bacheca]'));
  if (!DATA || !DATA.length || !boards.length) return;

  var canDialog = typeof HTMLDialogElement === 'function' && 'showModal' in HTMLDialogElement.prototype;
  var reduce = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  var EASE = 'cubic-bezier(.2, .8, .2, 1)';
  var byId = {};
  DATA.forEach(function (a) { byId[a.id] = a; });

  var L = {
    it: {
      all: 'Tutti', filters: 'Mostra gli articoli', latest: 'Ultimo articolo',
      cats: { casi: ['Caso di lavoro', 'Casi di lavoro'], app: ['App', 'App'], fatti: ['Fatto del momento', 'Fatti del momento'] },
      months: ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'],
      short: ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'],
      read: 'Leggi l’articolo', readIt: 'Leggi l’articolo', close: 'Chiudi',
      prev: 'Precedente', next: 'Successivo', prevL: 'Articolo precedente', nextL: 'Articolo successivo',
      imgs: 'Immagini dell’articolo', img: 'Immagine', of: 'di'
    },
    en: {
      all: 'All', filters: 'Show articles', latest: 'Latest article',
      cats: { casi: ['Case study', 'Case studies'], app: ['App', 'Apps'], fatti: ['News, explained', 'News, explained'] },
      months: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
      short: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
      read: 'Read the article', readIt: 'Read the article (in Italian)', close: 'Close',
      prev: 'Previous', next: 'Next', prevL: 'Previous article', nextL: 'Next article',
      imgs: 'Article images', img: 'Image', of: 'of'
    }
  };

  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function fmt(d, t, short) { var p = d.split('-'); return +p[2] + ' ' + (short ? t.short : t.months)[+p[1] - 1] + ' ' + p[0]; }
  function srcOf(im, lang) { return lang === 'en' && im.srcEn ? im.srcEn : im.src; }
  function thumbOf(im, lang) {
    if (im.thumb && !(lang === 'en' && im.srcEn)) return im.thumb;
    return 'assets/img/bacheca/' + srcOf(im, lang).split('/').pop().replace(/\.[a-z]+$/i, '') + '.jpg';
  }
  function hrefOf(a, lang) { return lang === 'en' && a.hrefEn ? a.hrefEn : a.href; }
  function shortTitle(s) { var m = s.match(/^[^:?]+\??/); return m ? m[0].trim() : s; }
  function count(path, title) {
    try { if (window.goatcounter && window.goatcounter.count) window.goatcounter.count({ path: path, title: title, event: true }); } catch (e) { /* statistiche facoltative */ }
  }

  /* Ordine delle immagini: prima le copertine di tutti gli articoli (dal più recente), poi le altre a giro. */
  function pinList(limit) {
    var out = [], max = 0;
    DATA.forEach(function (a) { out.push([a, 0]); max = Math.max(max, a.imgs.length); });
    for (var r = 1; r < max; r++) DATA.forEach(function (a) { if (a.imgs[r]) out.push([a, r]); });
    return limit ? out.slice(0, limit) : out;
  }

  /* ─── Muro ─── */
  function layout(grid) {
    var cs = getComputedStyle(grid);
    var gap = parseFloat(cs.columnGap) || 16;
    var row = parseFloat(cs.gridAutoRows) || 4;
    [].forEach.call(grid.children, function (p) {
      if (p.hidden) return;
      var h = p.getBoundingClientRect().height;
      p.style.gridRowEnd = 'span ' + Math.max(1, Math.ceil((h + gap + 6) / row));
    });
  }

  function build(board) {
    var lang = board.getAttribute('data-lang') === 'en' ? 'en' : 'it';
    var t = L[lang];
    var base = board.getAttribute('data-base') || '';
    var limit = parseInt(board.getAttribute('data-limit'), 10) || 0;
    var wide = board.hasAttribute('data-wide');
    var pins = pinList(limit);
    var st = { board: board, lang: lang, base: base, t: t };
    board.textContent = '';
    board.setAttribute('data-f', 'all');

    if (board.hasAttribute('data-filters')) {
      var bar = document.createElement('div');
      bar.className = 'bacheca__filtri';
      bar.setAttribute('role', 'group');
      bar.setAttribute('aria-label', t.filters);
      var cats = [['all', t.all, DATA.length]];
      ['casi', 'app', 'fatti'].forEach(function (c) {
        var n = DATA.filter(function (a) { return a.cat === c; }).length;
        if (n) cats.push([c, t.cats[c][1], n]);
      });
      bar.innerHTML = cats.map(function (c) {
        return '<button type="button" data-f="' + c[0] + '" aria-pressed="' + (c[0] === 'all') + '">' + esc(c[1]) + '<small>' + c[2] + '</small></button>';
      }).join('');
      bar.addEventListener('click', function (e) {
        var b = e.target.closest('button[data-f]');
        if (b) setFilter(st, b.getAttribute('data-f'));
      });
      board.appendChild(bar);
      st.bar = bar;
    }

    var grid = document.createElement('div');
    grid.className = 'bacheca__muro';
    grid.innerHTML = pins.map(function (p, k) {
      var a = p[0], i = p[1], im = a.imgs[i], txt = a[lang];
      var ratio = Math.min(im.h / im.w, 1.5);
      var cls = 'pin' + (i ? ' pin--extra' : '') + (k === 0 && wide ? ' pin--wide' : '');
      var cap = i
        ? '<span class="pin__t2">' + esc(im[lang]) + '</span><span class="pin__meta">' + esc(shortTitle(txt.title)) + '</span>'
        : '<span class="pin__meta">' + (k === 0 && wide ? esc(t.latest) + ' · ' : '') + esc(fmt(a.date, t, true)) + ' · ' + esc(t.cats[a.cat][0]) + '</span>' +
          '<strong class="pin__t">' + esc(txt.title) + '</strong>' + (k === 0 && wide ? '<span class="pin__sum">' + esc(txt.sum) + '</span>' : '');
      return '<a class="' + cls + '" href="' + esc(base + hrefOf(a, lang)) + '"' + (lang === 'en' && !a.hrefEn ? ' hreflang="it"' : '') +
        ' data-id="' + a.id + '" data-i="' + i + '" data-cat="' + a.cat + '">' +
        '<span class="pin__img" style="aspect-ratio:' + im.w + ' / ' + Math.round(im.w * ratio) + '">' +
        '<img src="' + esc(base + thumbOf(im, lang)) + '" alt="" width="' + im.w + '" height="' + im.h + '" loading="' + (k < 8 ? 'eager' : 'lazy') + '" decoding="async"></span>' +
        '<span class="pin__cap">' + cap + '</span></a>';
    }).join('');
    board.appendChild(grid);
    st.grid = grid;

    var queued = false;
    function relayout() {
      if (queued) return;
      queued = true;
      requestAnimationFrame(function () { queued = false; layout(grid); });
    }
    layout(grid);
    if ('ResizeObserver' in window) new ResizeObserver(relayout).observe(grid);
    else window.addEventListener('resize', relayout);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(relayout);
    grid.addEventListener('load', relayout, true);

    if (canDialog) {
      grid.addEventListener('click', function (e) {
        var pin = e.target.closest('.pin');
        if (!pin || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        open(st, pin.getAttribute('data-id'), +pin.getAttribute('data-i'), pin);
      });
      /* Prepara l'immagine grande quando il puntatore si avvicina. */
      grid.addEventListener('pointerover', function (e) {
        var pin = e.target.closest('.pin');
        if (!pin || pin._pre) return;
        pin._pre = true;
        var im = byId[pin.getAttribute('data-id')].imgs[+pin.getAttribute('data-i')];
        new Image().src = base + srcOf(im, lang);
      });
    }
    st.relayout = relayout;
    return st;
  }

  function setFilter(st, f) {
    st.board.setAttribute('data-f', f);
    [].forEach.call(st.grid.children, function (p) { p.hidden = f !== 'all' && p.getAttribute('data-cat') !== f; });
    if (st.bar) [].forEach.call(st.bar.querySelectorAll('button'), function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-f') === f)); });
    layout(st.grid);
  }

  /* ─── Bolla ─── */
  var dlg, card, fig, mimg, mcap, meta, title, sum, thumbs, read, prevB, nextB, cnt, closeB;
  var cur = null, closing = false, prevHash = '', anims = [];

  function ensureDialog() {
    if (dlg) return;
    dlg = document.createElement('dialog');
    dlg.className = 'bolla';
    dlg.setAttribute('aria-labelledby', 'bolla-t');
    dlg.innerHTML =
      '<div class="bolla__card">' +
        '<button type="button" class="bolla__x"><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button>' +
        '<figure class="bolla__fig"><img class="bolla__img" alt=""><figcaption class="bolla__cap"></figcaption></figure>' +
        '<div class="bolla__txt">' +
          '<p class="bolla__meta"></p><h2 class="bolla__t" id="bolla-t"></h2><p class="bolla__sum"></p>' +
          '<div class="bolla__thumbs" role="group"></div>' +
          '<a class="bolla__read"></a>' +
          '<div class="bolla__nav"><button type="button" data-go="-1"></button><span class="bolla__count"></span><button type="button" data-go="1"></button></div>' +
        '</div>' +
      '</div>';
    document.body.appendChild(dlg);
    function q(s) { return dlg.querySelector(s); }
    card = q('.bolla__card'); fig = q('.bolla__fig'); mimg = q('.bolla__img'); mcap = q('.bolla__cap');
    meta = q('.bolla__meta'); title = q('.bolla__t'); sum = q('.bolla__sum'); thumbs = q('.bolla__thumbs');
    read = q('.bolla__read'); prevB = q('[data-go="-1"]'); nextB = q('[data-go="1"]'); cnt = q('.bolla__count'); closeB = q('.bolla__x');

    closeB.addEventListener('click', close);
    dlg.addEventListener('click', function (e) { if (e.target === dlg) close(); });
    dlg.addEventListener('cancel', function (e) { e.preventDefault(); close(); });
    /* Se il browser chiude il dialogo da solo (es. Esc premuto due volte), rimetti a posto la pagina. */
    dlg.addEventListener('close', function () {
      if (!cur) return;
      stopAnims();
      dlg.classList.remove('is-closing');
      mimg.style.visibility = '';
      lock(false);
      cur = null;
      closing = false;
    });
    dlg.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); }
      if (e.key === 'ArrowRight') { e.preventDefault(); go(1); }
    });
    prevB.addEventListener('click', function () { go(-1); });
    nextB.addEventListener('click', function () { go(1); });
    thumbs.addEventListener('click', function (e) {
      var b = e.target.closest('button[data-i]');
      if (b) showImage(+b.getAttribute('data-i'), true);
    });
    read.addEventListener('click', function () { if (cur) count('bacheca-leggi-' + cur.id, 'Bacheca: leggi ' + byId[cur.id][cur.st.lang].title); });
    window.addEventListener('resize', function () { if (cur) fit(); });
  }

  function visibleIds(st) {
    var seen = {}, ids = [];
    [].forEach.call(st.grid.children, function (p) {
      var id = p.getAttribute('data-id');
      if (!p.hidden && !seen[id]) { seen[id] = true; ids.push(id); }
    });
    return DATA.map(function (a) { return a.id; }).filter(function (id) { return seen[id]; });
  }

  function render() {
    var st = cur.st, t = st.t, lang = st.lang, a = byId[cur.id];
    closeB.setAttribute('aria-label', t.close);
    meta.textContent = fmt(a.date, t) + ' · ' + t.cats[a.cat][0];
    title.textContent = a[lang].title;
    sum.textContent = a[lang].sum;
    read.href = st.base + hrefOf(a, lang);
    if (lang === 'en' && !a.hrefEn) read.setAttribute('hreflang', 'it'); else read.removeAttribute('hreflang');
    read.innerHTML = esc(lang === 'en' && !a.hrefEn ? t.readIt : t.read) + ' <span aria-hidden="true">→</span>';
    thumbs.hidden = a.imgs.length < 2;
    thumbs.setAttribute('aria-label', t.imgs);
    thumbs.innerHTML = a.imgs.length < 2 ? '' : a.imgs.map(function (im, i) {
      return '<button type="button" data-i="' + i + '" aria-label="' + esc(t.img + ' ' + (i + 1) + ' ' + t.of + ' ' + a.imgs.length + ': ' + im[lang]) + '">' +
        '<img src="' + esc(st.base + thumbOf(im, lang)) + '" alt="" loading="lazy"></button>';
    }).join('');
    var ids = visibleIds(st), k = ids.indexOf(cur.id);
    prevB.textContent = '← ' + t.prev; prevB.setAttribute('aria-label', t.prevL);
    nextB.textContent = t.next + ' →'; nextB.setAttribute('aria-label', t.nextL);
    cnt.textContent = (k + 1) + ' / ' + ids.length;
    prevB.hidden = nextB.hidden = cnt.hidden = ids.length < 2;
    showImage(cur.i, false);
  }

  function showImage(i, fade) {
    var st = cur.st, lang = st.lang, a = byId[cur.id], im = a.imgs[i];
    cur.i = i;
    var thumb = st.base + thumbOf(im, lang), full = st.base + srcOf(im, lang);
    mimg.width = im.w; mimg.height = im.h;
    mimg.alt = im[lang];
    mimg.src = thumb;
    if (full !== thumb) {
      var pre = new Image();
      pre.src = full;
      var want = cur.id + ':' + i;
      (pre.decode ? pre.decode() : Promise.resolve()).then(function () {
        if (cur && cur.id + ':' + cur.i === want) mimg.src = full;
      }, function () {});
    }
    mcap.textContent = im[lang];
    [].forEach.call(thumbs.querySelectorAll('button'), function (b) { b.setAttribute('aria-current', String(+b.getAttribute('data-i') === i)); });
    fit();
    if (fade && !reduce.matches) mimg.animate([{ opacity: .2 }, { opacity: 1 }], { duration: 220, easing: 'ease-out' });
  }

  /* L'immagine grande prende la misura giusta: tutta la colonna, senza superare l'altezza disponibile. */
  function fit() {
    var im = byId[cur.id].imgs[cur.i];
    var narrow = window.innerWidth < 760;
    var cs = getComputedStyle(fig);
    var colW = fig.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    var maxH = narrow ? Math.min(window.innerHeight * .56, 560) : Math.min(window.innerHeight - 48 - 130, 720);
    var ratio = im.h / im.w;
    var w = Math.max(120, Math.min(colW, maxH / ratio));
    mimg.style.width = Math.round(w) + 'px';
    mimg.style.height = Math.round(w * ratio) + 'px';
  }

  function fly(from, to, src, r1, r2, dur) {
    var el = document.createElement('img');
    el.className = 'bolla__fly';
    el.alt = '';
    el.src = src;
    dlg.appendChild(el);
    var an = el.animate([
      { left: from.left + 'px', top: from.top + 'px', width: from.width + 'px', height: from.height + 'px', borderRadius: r1 + 'px' },
      { left: to.left + 'px', top: to.top + 'px', width: to.width + 'px', height: to.height + 'px', borderRadius: r2 + 'px' }
    ], { duration: dur, easing: EASE, fill: 'forwards' });
    return an.finished.then(function () { return el; }, function () { return el; });
  }

  function onScreen(el) {
    if (!el || el.hidden || !el.offsetParent) return false;
    var r = el.getBoundingClientRect();
    return r.width > 0 && r.bottom > 0 && r.top < window.innerHeight;
  }

  function pinFor(st, id, i) {
    return st.grid.querySelector('.pin[data-id="' + id + '"][data-i="' + i + '"]') || st.grid.querySelector('.pin[data-id="' + id + '"][data-i="0"]');
  }

  function lock(on) {
    var de = document.documentElement;
    if (on) {
      var sw = window.innerWidth - de.clientWidth;
      de.classList.add('bolla-aperta');
      if (sw > 0) document.body.style.paddingRight = sw + 'px';
    } else {
      de.classList.remove('bolla-aperta');
      document.body.style.paddingRight = '';
    }
  }

  function stopAnims() { anims.forEach(function (a) { try { a.cancel(); } catch (e) { /* già finita */ } }); anims = []; }

  function open(st, id, i, pin) {
    ensureDialog();
    if (closing) return;
    stopAnims();
    cur = { st: st, id: id, i: i, pin: pin };
    if (!dlg.open) {
      prevHash = location.hash && location.hash.indexOf('#articolo-') !== 0 ? location.hash : '';
      lock(true);
      dlg.classList.remove('is-closing');
      dlg.showModal();
    }
    render();
    try { history.replaceState(history.state, '', '#articolo-' + id); } catch (e) { /* file:// */ }
    count('bacheca-' + id, 'Bacheca: ' + byId[id][st.lang].title);
    closeB.focus({ preventScroll: true });
    card.scrollTop = 0;

    if (reduce.matches || !onScreen(pin)) {
      if (!reduce.matches) anims.push(card.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: 'ease-out' }));
      return;
    }
    var pimg = pin.querySelector('img');
    var from = pimg.getBoundingClientRect(), to = mimg.getBoundingClientRect();
    mimg.style.visibility = 'hidden';
    anims.push(card.animate([{ opacity: 0, transform: 'scale(.965)' }, { opacity: 1, transform: 'none' }], { duration: 300, delay: 70, easing: EASE, fill: 'backwards' }));
    fly(from, to, pimg.currentSrc || pimg.src, 10, 6, 420).then(function (el) {
      mimg.style.visibility = '';
      el.remove();
    });
  }

  function go(step) {
    if (!cur || closing) return;
    var ids = visibleIds(cur.st), k = ids.indexOf(cur.id);
    if (ids.length < 2) return;
    var id = ids[(k + step + ids.length) % ids.length];
    cur.id = id; cur.i = 0; cur.pin = pinFor(cur.st, id, 0);
    render();
    card.scrollTop = 0;
    try { history.replaceState(history.state, '', '#articolo-' + id); } catch (e) { /* file:// */ }
    count('bacheca-' + id, 'Bacheca: ' + byId[id][cur.st.lang].title);
    if (!reduce.matches) {
      var dx = step > 0 ? 18 : -18;
      card.querySelector('.bolla__txt').animate([{ opacity: 0, transform: 'translateX(' + dx + 'px)' }, { opacity: 1, transform: 'none' }], { duration: 240, easing: EASE });
      mimg.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 240, easing: 'ease-out' });
    }
  }

  function finish() {
    stopAnims();
    dlg.close();
    dlg.classList.remove('is-closing');
    mimg.style.visibility = '';
    lock(false);
    var back = cur && (pinFor(cur.st, cur.id, cur.i) || cur.pin);
    try { history.replaceState(history.state, '', prevHash || (location.pathname + location.search)); } catch (e) { /* file:// */ }
    cur = null;
    closing = false;
    if (back) back.focus({ preventScroll: true });
  }

  function close() {
    if (!cur || closing) return;
    closing = true;
    dlg.classList.add('is-closing');
    var pin = pinFor(cur.st, cur.id, cur.i);
    if (reduce.matches || !onScreen(pin)) {
      if (reduce.matches) { finish(); return; }
      anims.push(card.animate([{ opacity: 1 }, { opacity: 0, transform: 'scale(.97)' }], { duration: 180, easing: 'ease-in', fill: 'forwards' }));
      setTimeout(finish, 190);
      return;
    }
    var pimg = pin.querySelector('img');
    var from = mimg.getBoundingClientRect(), to = pimg.getBoundingClientRect();
    var src = mimg.currentSrc || mimg.src;
    mimg.style.visibility = 'hidden';
    anims.push(card.animate([{ opacity: 1 }, { opacity: 0, transform: 'scale(.97)' }], { duration: 200, easing: 'ease-in', fill: 'forwards' }));
    fly(from, to, src, 6, 10, 320).then(function (el) { el.remove(); finish(); });
  }

  /* ─── Avvio ─── */
  var states = boards.map(build);

  /* Link diretti: #articolo-<id> apre la bolla; i vecchi indirizzi delle sezioni del blog aprono il filtro giusto. */
  var h = location.hash;
  var oldAnchors = { '#casi': 'casi', '#articoli-app': 'app', '#fatti-del-momento': 'fatti' };
  if (oldAnchors[h] && states[0].bar) setFilter(states[0], oldAnchors[h]);
  var m = h.match(/^#articolo-([\w-]+)$/);
  if (m && canDialog && byId[m[1]]) {
    var st0 = states.filter(function (s) { return s.grid.querySelector('.pin[data-id="' + m[1] + '"]'); })[0];
    if (st0) {
      var p0 = pinFor(st0, m[1], 0);
      st0.board.scrollIntoView({ block: 'start' });
      open(st0, m[1], 0, p0);
    }
  }
})();
