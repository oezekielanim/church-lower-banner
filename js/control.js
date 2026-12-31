/* ---------------------------------------------------------------------------
   control.js - the operator dock.

   Owns the authoritative state, persists everything, and republishes on a slow
   heartbeat so a banner source that was refreshed or re-enabled catches up on
   its own. Every publish carries a monotonic rev, so a repeated or duplicated
   message can never make a live banner re-animate.
   --------------------------------------------------------------------------- */
(function () {
  'use strict';

  var S = window.TacState;
  var $ = function (id) { return document.getElementById(id); };

  /* ------------------------------- storage -------------------------------- */

  var LS_PRESETS = 'tacgh.banner.presets.v1';

  function load(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) { return fallback; }
  }
  function save(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) {}
  }

  var state = S.normalise(load(S.LS_KEY, null));
  var cfg = Object.assign(S.defaultConfig(), load(S.LS_CFG, {}));
  var presets = load(LS_PRESETS, null) || S.PRESETS.slice();

  // A dock reload must never leave the operator believing a banner is up.
  // The banner itself is the source of truth for what is on air, and it starts
  // from the persisted state, so we keep visible as-is but re-publish it.

  /* ------------------------------- transport ------------------------------ */

  var obs = new window.ObsWs();
  var bus = new window.TacBus.Publisher(obs);

  var previewFrame = $('previewFrame');
  previewFrame.addEventListener('load', function () {
    bus.addTarget(previewFrame.contentWindow);
    publish(false);                       // seed the freshly loaded preview
  });

  /* The preview always shows the banner, whether or not it is on air - it is
     there so the operator can check the wording before pressing SHOW. The
     +0.5 rev makes this copy outrank the real state inside the preview frame
     no matter which transport lands first. */
  function previewOf(st) {
    var pv = JSON.parse(JSON.stringify(st));
    pv.rev = st.rev + 0.5;
    pv.visible = !!(st.title || st.desc);
    pv.hideAt = 0;                        // never auto-hide the preview
    return pv;
  }

  /* Bump rev on every publish; bump showSeq only for an actual SHOW. */
  function publish(isShow) {
    state.rev = Date.now();               // monotonic and comparable across reloads
    if (isShow) state.showSeq++;
    save(S.LS_KEY, state);
    bus.publish(state, previewOf(state));
    paintStatus();
  }

  /* Heartbeat: cheap, and it is what makes a refreshed browser source recover
     without the operator touching anything. */
  setInterval(function () {
    if (obs.isReady()) bus.publish(state, previewOf(state));
  }, 2000);

  /* ------------------------------ status UI ------------------------------- */

  var statusEl = $('status'), statusTxt = $('statusTxt'), statusTimer = $('statusTimer');

  function paintStatus() {
    var live = !!state.visible;
    statusEl.classList.toggle('live', live);
    statusTxt.textContent = live ? 'Banner live on air' : 'Banner hidden';
    var tag = $('previewTag');
    tag.classList.toggle('live', live);
    tag.textContent = live ? 'On air' : 'Off air';
    if (!live || !state.hideAt) statusTimer.textContent = '';
  }

  setInterval(function () {
    if (!state.visible) return;
    if (state.hideAt) {
      var left = Math.max(0, Math.round((state.hideAt - Date.now()) / 1000));
      statusTimer.textContent = left + 's';
      if (left === 0) {
        // The banner hides itself on the same deadline; mirror it here.
        state.visible = false;
        state.hideAt = 0;
        save(S.LS_KEY, state);
        paintStatus();
      }
    }
  }, 250);

  /* --------------------------- obs link indicator ------------------------- */

  var linkBtn = $('linkBtn'), linkTxt = $('linkTxt');
  var LINK_LABEL = {
    idle: 'Offline', connecting: 'Connecting', identifying: 'Authenticating',
    ready: 'Connected', error: 'No link', closed: 'Offline'
  };

  obs.on('status', function (s) {
    linkBtn.dataset.s = s.status;
    linkTxt.textContent = LINK_LABEL[s.status] || s.status;
    linkBtn.title = s.error || 'obs-websocket: ' + s.status;
    if (s.status === 'ready') {
      bus.publish(state, previewOf(state));   // immediately sync the real banner
      refreshScenes();
    }
  });

  linkBtn.addEventListener('click', function () { obs.connect(cfg); });

  /* --------------------------- field <-> state ---------------------------- */

  var elTitle = $('title'), elDesc = $('desc');

  function pullText() {
    state.title = S.clampText(elTitle.value, S.TITLE_LIMIT).toUpperCase();
    state.desc = S.clampText(elDesc.value, S.DESC_LIMIT);
  }

  function paintCounts() {
    var t = elTitle.value.length, d = elDesc.value.length;
    $('titleCount').textContent = t + '/' + S.TITLE_LIMIT;
    $('descCount').textContent = d + '/' + S.DESC_LIMIT;
    $('titleCount').classList.toggle('over', t >= S.TITLE_LIMIT);
    $('descCount').classList.toggle('over', d >= S.DESC_LIMIT);
  }

  /* Live typing updates the banner text in place, but only while it is up. */
  function onTextInput() {
    // Hard character limit, enforced in the field itself.
    if (elTitle.value.length > S.TITLE_LIMIT) elTitle.value = elTitle.value.slice(0, S.TITLE_LIMIT);
    if (elDesc.value.length > S.DESC_LIMIT) elDesc.value = elDesc.value.slice(0, S.DESC_LIMIT);
    paintCounts();
    pullText();
    publish(false);
  }

  elTitle.addEventListener('input', onTextInput);
  elDesc.addEventListener('input', onTextInput);

  /* -------------------------------- actions ------------------------------- */

  var showBtn = $('showBtn');
  var showLock = false;                   // guards against a double click / key repeat

  function doShow() {
    if (showLock) return;
    showLock = true;
    showBtn.disabled = true;
    setTimeout(function () { showLock = false; showBtn.disabled = false; }, 450);

    pullText();
    if (!state.title && !state.desc) { toast('Nothing to show - enter a title first', true); return; }

    state.visible = true;
    state.hideAt = cfg.duration > 0 ? Date.now() + cfg.duration * 1000 : 0;

    if (cfg.manageSource && obs.isReady() && cfg.sceneName) {
      // Enable the scene item first, give the source a moment to be composited,
      // then animate in - otherwise the banner pops in mid-animation.
      obs.setSourceEnabled(cfg.sceneName, cfg.sourceName, true).then(function (ok) {
        if (!ok) toast('"' + cfg.sourceName + '" is not in ' + cfg.sceneName, true);
        setTimeout(function () { publish(true); }, 220);
      });
    } else {
      publish(true);
    }
  }

  function doHide() {
    if (!state.visible) { publish(false); return; }
    state.visible = false;
    state.hideAt = 0;
    publish(false);

    if (cfg.manageSource && obs.isReady() && cfg.sceneName) {
      // Wait out the exit animation before pulling the source, so the operator
      // sees the animation and not a cut.
      setTimeout(function () {
        obs.setSourceEnabled(cfg.sceneName, cfg.sourceName, false);
      }, 420);
    }
  }

  function doClear() {
    elTitle.value = '';
    elDesc.value = '';
    paintCounts();
    pullText();
    state.visible = false;
    state.hideAt = 0;
    publish(false);
    elTitle.focus();
  }

  showBtn.addEventListener('click', doShow);
  $('hideBtn').addEventListener('click', doHide);
  $('clearBtn').addEventListener('click', doClear);

  /* Enter in either text field is the fastest possible path to air. */
  [elTitle, elDesc].forEach(function (el) {
    el.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); doShow(); }
    });
  });

  /* ------------------------------- presets -------------------------------- */

  var presetSel = $('presetSel');

  function paintPresets() {
    presetSel.innerHTML = '';
    presets.forEach(function (p, i) {
      var o = document.createElement('option');
      o.value = String(i);
      o.textContent = (i < 9 ? (i + 1) + '. ' : '') + p.name;
      presetSel.appendChild(o);
    });
  }

  function applyPreset(i) {
    var p = presets[i];
    if (!p) return;
    presetSel.value = String(i);
    elTitle.value = p.title;
    elDesc.value = p.desc;
    paintCounts();
    pullText();
    publish(false);
  }

  $('presetLoad').addEventListener('click', function () { applyPreset(Number(presetSel.value)); });
  presetSel.addEventListener('change', function () { applyPreset(Number(presetSel.value)); });

  $('presetSave').addEventListener('click', function () {
    pullText();
    if (!state.title) { toast('Enter a title before saving a preset', true); return; }
    var name = prompt('Preset name:', state.title);
    if (name === null) return;
    name = S.clampText(name, 40) || state.title;
    var existing = -1;
    presets.forEach(function (p, i) { if (p.name.toLowerCase() === name.toLowerCase()) existing = i; });
    var entry = { name: name, title: state.title, desc: state.desc };
    if (existing >= 0) presets[existing] = entry; else presets.push(entry);
    save(LS_PRESETS, presets);
    paintPresets();
    presetSel.value = String(existing >= 0 ? existing : presets.length - 1);
    toast('Preset "' + name + '" saved');
  });

  /* ------------------------------- settings ------------------------------- */

  /* Binds one control to state.style / cfg and republishes on change. */
  function bindStyle(id, key, outId, transform) {
    var el = $(id), out = outId ? $(outId) : null;
    var isCheck = el.type === 'checkbox';
    var isRange = el.type === 'range';

    function paint() {
      var v = state.style[key];
      if (isCheck) el.checked = !!v; else el.value = String(v);
      if (out) out.textContent = v + '%';
    }
    el.addEventListener(isRange ? 'input' : 'change', function () {
      var v = isCheck ? el.checked : (isRange ? Number(el.value) : el.value);
      state.style[key] = transform ? transform(v) : v;
      if (out) out.textContent = state.style[key] + '%';
      publish(false);
    });
    paint();
    return paint;
  }

  /* The design picker: one radio tile per entry in TacState.DESIGNS. */
  function buildDesigns() {
    var box = $('designs');
    var radios = S.DESIGNS.map(function (d) {
      var tile = document.createElement('label');
      tile.className = 'design';
      tile.title = d.hint;

      var radio = document.createElement('input');
      radio.type = 'radio';
      radio.name = 'design';
      radio.value = d.id;
      radio.addEventListener('change', function () {
        state.style.design = d.id;
        paint();
        publish(false);
      });

      var img = document.createElement('img');
      img.src = 'assets/designs/' + d.id + '.png';
      img.alt = '';

      var name = document.createElement('span');
      name.textContent = d.name;

      tile.appendChild(radio);
      tile.appendChild(img);
      tile.appendChild(name);
      box.appendChild(tile);
      return radio;
    });

    function paint() {
      radios.forEach(function (r, i) {
        r.checked = r.value === state.style.design;
        if (r.checked) $('designName').textContent = S.DESIGNS[i].name;
      });
    }
    paint();
  }
  buildDesigns();

  var paintStyle = [
    bindStyle('anim', 'anim'),
    bindStyle('pos', 'pos'),
    bindStyle('align', 'align'),
    bindStyle('accent', 'accent'),
    bindStyle('scale', 'scale', 'scaleOut'),
    bindStyle('titleSize', 'titleSize', 'titleSizeOut'),
    bindStyle('descSize', 'descSize', 'descSizeOut'),
    bindStyle('showLogo', 'showLogo'),
    bindStyle('showRule', 'showRule')
  ];

  $('resetLook').addEventListener('click', function () {
    var design = state.style.design;      // chosen separately, so not reset here
    state.style = S.defaultState().style;
    state.style.design = design;
    paintStyle.forEach(function (f) { f(); });
    publish(false);
    toast('Look reset to defaults');
  });

  function bindCfg(id, key, coerce) {
    var el = $(id);
    var isCheck = el.type === 'checkbox';
    if (isCheck) el.checked = !!cfg[key]; else el.value = String(cfg[key]);
    el.addEventListener(isCheck ? 'change' : (el.tagName === 'SELECT' ? 'change' : 'input'), function () {
      cfg[key] = isCheck ? el.checked : (coerce ? coerce(el.value) : el.value);
      save(S.LS_CFG, cfg);
    });
  }

  bindCfg('duration', 'duration', Number);
  bindCfg('obsHost', 'obsHost');
  bindCfg('obsPort', 'obsPort', function (v) { return Number(v) || 4455; });
  bindCfg('obsPassword', 'obsPassword');
  bindCfg('manageSource', 'manageSource');
  bindCfg('sourceName', 'sourceName');
  bindCfg('sceneName', 'sceneName');

  /* Changing the duration while the banner is already up re-arms the timer. */
  $('duration').addEventListener('change', function () {
    if (!state.visible) return;
    state.hideAt = cfg.duration > 0 ? Date.now() + cfg.duration * 1000 : 0;
    publish(false);
  });

  $('obsConnect').addEventListener('click', function () { obs.connect(cfg); toast('Connecting to OBS...'); });
  $('obsDisconnect').addEventListener('click', function () { obs.disconnect(); });

  function refreshScenes() {
    var sel = $('sceneName');
    obs.getScenes().then(function (names) {
      var want = cfg.sceneName;
      sel.innerHTML = '';
      var blank = document.createElement('option');
      blank.value = ''; blank.textContent = '-';
      sel.appendChild(blank);
      names.forEach(function (n) {
        var o = document.createElement('option');
        o.value = n; o.textContent = n;
        sel.appendChild(o);
      });
      sel.value = names.indexOf(want) >= 0 ? want : '';
      cfg.sceneName = sel.value;
      save(S.LS_CFG, cfg);
    }).catch(function () {});
  }

  /* -------------------------- preview-only tools -------------------------- */

  var previewBox = $('previewBox');
  var pvVideo = $('pvVideo');

  pvVideo.addEventListener('click', function () {
    var on = previewBox.classList.toggle('on-video');
    pvVideo.classList.toggle('on', on);
  });

  // Replay re-animates the preview only, by reloading that iframe. The real
  // banner source is untouched.
  $('pvReplay').addEventListener('click', function () {
    previewFrame.contentWindow.location.reload();
  });

  /* ----------------------------- shortcuts -------------------------------- */

  document.addEventListener('keydown', function (e) {
    if (!(e.ctrlKey || e.metaKey)) return;
    var k = e.key.toLowerCase();
    if (k === 'enter') { e.preventDefault(); doShow(); return; }
    if (k === 'h') { e.preventDefault(); doHide(); return; }
    if (k === 'l') { e.preventDefault(); doClear(); return; }
    if (k >= '1' && k <= '9') {
      var i = Number(k) - 1;
      if (presets[i]) { e.preventDefault(); applyPreset(i); }
    }
  });

  /* -------------------------------- toast --------------------------------- */

  var toastEl = $('toast'), toastTimer = null;
  function toast(msg, bad) {
    toastEl.textContent = msg;
    toastEl.classList.toggle('bad', !!bad);
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('show'); }, 2600);
  }

  /* --------------------------------- boot --------------------------------- */

  $('barLogo').src = window.TAC_LOGO;
  elTitle.value = state.title;
  elDesc.value = state.desc;
  paintCounts();
  paintPresets();
  paintStatus();

  // Remember which panels the operator left open.
  ['secDesign', 'secTiming', 'secLook', 'secObs', 'secHelp'].forEach(function (id) {
    var d = $(id), key = 'tacgh.open.' + id;
    d.open = load(key, d.open) === true;   // the markup sets the first-run default
    d.addEventListener('toggle', function () { save(key, d.open); });
  });

  if (cfg.autoConnect) obs.connect(cfg);
  publish(false);
})();
