/* ---------------------------------------------------------------------------
   banner.js - the renderer.

   The banner holds no opinions: it receives a state object and makes the DOM
   match it. That keeps it stateless across reloads (OBS can refresh or
   re-enable the source at any moment and the last state is restored from
   localStorage by the bus) and it makes duplicate messages harmless.
   --------------------------------------------------------------------------- */
(function () {
  'use strict';

  var S = window.TacState;

  var stage  = document.getElementById('stage');
  var banner = document.getElementById('banner');
  var elTitle = document.getElementById('title');
  var elDesc  = document.getElementById('desc');
  var markImg = document.getElementById('markImg');

  markImg.src = window.TAC_LOGO;

  var current = null;          // last applied state
  var hideTimer = null;        // auto-hide (duration) timer
  var outTimer = null;         // clears .is-out once the exit finishes

  /* --------------------------- style application -------------------------- */

  function applyStyle(st) {
    var s = st.style;
    stage.dataset.design = s.design;
    banner.dataset.design = s.design;
    stage.dataset.pos = s.pos;
    stage.dataset.anim = s.anim;
    banner.dataset.logo = s.showLogo ? 'on' : 'off';
    banner.dataset.rule = s.showRule ? 'on' : 'off';
    banner.dataset.align = s.align;
    banner.dataset.accent = s.accent;

    var root = document.documentElement.style;
    root.setProperty('--sf', (s.scale / 100).toFixed(4));
    root.setProperty('--title-f', (s.titleSize / 100).toFixed(4));
    root.setProperty('--desc-f', (s.descSize / 100).toFixed(4));
  }

  function applyText(st) {
    // textContent, never innerHTML - operator input is never markup.
    if (elTitle.textContent !== st.title) elTitle.textContent = st.title;
    if (elDesc.textContent !== st.desc) elDesc.textContent = st.desc;
  }

  /* ------------------------------ transitions ----------------------------- */

  function playIn() {
    clearTimeout(outTimer);
    banner.classList.remove('is-out');
    // Force a reflow so re-adding .is-in restarts the keyframes even when the
    // banner was already showing (a text change while live re-animates cleanly).
    banner.classList.remove('is-in');
    void banner.offsetWidth;
    banner.classList.add('is-in');
  }

  function playOut() {
    if (!banner.classList.contains('is-in')) return;   // already hidden: no-op
    banner.classList.remove('is-in');
    banner.classList.add('is-out');
    clearTimeout(outTimer);
    outTimer = setTimeout(function () {
      banner.classList.remove('is-out');               // settle to opacity 0
    }, 340);
  }

  /* ------------------------------ auto hide ------------------------------- */

  function armAutoHide(st) {
    clearTimeout(hideTimer);
    if (!st.visible || !st.hideAt) return;
    var ms = st.hideAt - Date.now();
    if (ms <= 0) { playOut(); return; }
    hideTimer = setTimeout(function () {
      // The banner hides itself so a closed or crashed dock cannot leave a
      // graphic stuck on air.
      playOut();
      if (current) current.visible = false;
    }, ms);
  }

  /* -------------------------------- render -------------------------------- */

  function render(st) {
    var prev = current;
    current = st;

    applyStyle(st);

    if (st.visible) {
      var textChanged = !prev || prev.title !== st.title || prev.desc !== st.desc;
      var wasVisible = prev && prev.visible && banner.classList.contains('is-in');
      var reShown = !prev || prev.showSeq !== st.showSeq;
      var designChanged = prev && prev.style.design !== st.style.design;

      applyText(st);

      // Re-animate only on an explicit SHOW, a text change or a new design (a
      // fresh entrance reads as intended; a mid-air shape swap does not). Any
      // other style tweak or a periodic re-sync updates in place.
      if (reShown || textChanged || designChanged || !wasVisible) playIn();
    } else {
      playOut();
    }

    armAutoHide(st);
  }

  /* Start hidden and wait for the dock; the bus immediately replays whatever
     was last on screen from localStorage, so a source refresh is seamless. */
  var bus = new window.TacBus.Receiver(render);

  /* Optional standalone mode, for lining the source up in OBS without the dock:
       banner.html?show=1&title=Sunday%20Service&desc=Praise&pos=bottom-left
     Any style key from TacState may be passed. Query params pin this instance,
     so a locked-off alignment view is never disturbed by dock traffic. */
  (function bootFromQuery() {
    var q = new URLSearchParams(location.search);
    if (!q.has('show') && !q.has('title') && !q.has('desc')) return;

    var st = S.normalise(null);
    if (q.has('title')) st.title = S.clampText(q.get('title'), S.TITLE_LIMIT).toUpperCase();
    if (q.has('desc')) st.desc = S.clampText(q.get('desc'), S.DESC_LIMIT);
    Object.keys(st.style).forEach(function (k) {
      if (!q.has(k)) return;
      var raw = q.get(k), base = st.style[k];
      if (typeof base === 'boolean') st.style[k] = raw !== '0' && raw !== 'false';
      else if (typeof base === 'number') st.style[k] = Number(raw) || base;
      else st.style[k] = raw;
    });
    st.style.design = S.designId(st.style.design);
    st.visible = q.get('show') !== '0';
    st.showSeq = 1;
    bus.lastRev = Infinity;         // pinned: ignore the dock for this instance
    render(st);
  })();

  // A repaint nudge when the canvas is resized (OBS transform changes).
  window.addEventListener('resize', function () {
    if (current) applyStyle(current);
  });
})();
