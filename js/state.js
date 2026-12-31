/* ---------------------------------------------------------------------------
   state.js — the single shared data model.

   Both banner.html and control.html load this file, so there is exactly one
   definition of "what a banner looks like". The dock owns the state and
   publishes it; the banner is a pure renderer of whatever it last received.
   --------------------------------------------------------------------------- */
(function (root) {
  'use strict';

  var LS_KEY = 'tacgh.banner.state.v1';
  var LS_CFG = 'tacgh.banner.config.v1';
  var EVENT_NAME = 'tacghBanner';          // obs-browser custom event name
  var CHANNEL = 'tacgh-banner';            // BroadcastChannel name

  var DESC_LIMIT = 90;                     // hard cap, enforced in the dock
  var TITLE_LIMIT = 48;

  /* The available designs. Each id matches a data-design block in
     css/designs.css and a thumbnail at assets/designs/<id>.png. */
  var DESIGNS = [
    { id: 'classic',  name: 'Classic',  hint: 'Angled navy panel - the original' },
    { id: 'strap',    name: 'Strap',    hint: 'Full-width broadcast band' },
    { id: 'blocks',   name: 'Blocks',   hint: 'White title over a coloured label' },
    { id: 'ribbon',   name: 'Ribbon',   hint: 'Slanted two-colour ribbons' },
    { id: 'capsule',  name: 'Capsule',  hint: 'Round badge, rounded bar, globe' },
    { id: 'line',     name: 'Line',     hint: 'Text on the picture, one brand line' },
    { id: 'frame',    name: 'Frame',    hint: 'Panel held by corner brackets' },
    { id: 'glass',    name: 'Glass',    hint: 'Translucent rounded panel' },
    { id: 'heritage', name: 'Heritage', hint: 'White card, serif title' }
  ];

  /* An unknown id (hand-typed URL, removed design) falls back to the classic
     rather than putting a half-styled banner on air. */
  function designId(id) {
    return DESIGNS.some(function (d) { return d.id === id; }) ? id : 'classic';
  }

  function defaultState() {
    return {
      rev: 0,                 // monotonic; receivers ignore anything not newer
      showSeq: 0,             // bumped on every SHOW, so an identical banner re-animates
      visible: false,
      title: 'SUNDAY WORSHIP SERVICE',
      desc: 'Praise & Worship',
      hideAt: 0,              // epoch ms for auto-hide; 0 = stay until HIDE
      style: {
        design: 'classic',    // any id from DESIGNS
        anim: 'slide-left',   // slide-left | slide-up | fade | wipe | scale
        pos: 'bottom-left',   // bottom-left | bottom-center | bottom-right | top-left | top-right
        align: 'left',        // left | center
        scale: 100,           // % overall size
        titleSize: 100,       // % of the title's base size
        descSize: 100,        // % of the description's base size
        accent: 'red-blue',   // red-blue | blue-red | red | blue
        showLogo: true,
        showRule: true        // the animated accent rule under the text
      }
    };
  }

  function defaultConfig() {
    return {
      obsHost: '127.0.0.1',
      obsPort: 4455,
      obsPassword: '',
      autoConnect: true,
      manageSource: false,        // let the dock toggle the OBS scene item too
      sceneName: '',
      sourceName: 'Lower Banner',
      duration: 0                 // seconds; 0 = manual hide
    };
  }

  var PRESETS = [
    { name: 'Worship Session',     title: 'PRAISE & WORSHIP',      desc: 'Lifting up the name of the Lord' },
    { name: 'Bible Reading',       title: 'SCRIPTURE READING',     desc: 'The Word of God' },
    { name: 'Sermon',              title: 'THE WORD',              desc: 'Ministering today' },
    { name: 'Offering',            title: 'TITHES & OFFERING',     desc: 'Giving cheerfully unto the Lord' },
    { name: 'Announcements',       title: 'ANNOUNCEMENTS',         desc: 'Notices for the week' },
    { name: 'Prayer',              title: 'INTERCESSORY PRAYER',   desc: 'Standing together in prayer' },
    { name: 'Special Presentation',title: 'SPECIAL PRESENTATION',  desc: 'Ministration' },
    { name: 'Welcome',             title: 'WELCOME',               desc: 'We are glad you joined us' },
    { name: 'Testimony',           title: 'TESTIMONY TIME',        desc: 'Giving God the glory' },
    { name: 'Closing',             title: 'BENEDICTION',           desc: 'Go in peace' }
  ];

  /* Deep-ish merge that tolerates older/partial payloads without throwing. */
  function normalise(incoming) {
    var base = defaultState();
    if (!incoming || typeof incoming !== 'object') return base;
    var out = base;
    ['rev', 'showSeq', 'hideAt'].forEach(function (k) {
      if (typeof incoming[k] === 'number' && isFinite(incoming[k])) out[k] = incoming[k];
    });
    if (typeof incoming.visible === 'boolean') out.visible = incoming.visible;
    if (typeof incoming.title === 'string') out.title = incoming.title;
    if (typeof incoming.desc === 'string') out.desc = incoming.desc;
    if (incoming.style && typeof incoming.style === 'object') {
      Object.keys(base.style).forEach(function (k) {
        var v = incoming.style[k];
        if (v !== undefined && v !== null && typeof v === typeof base.style[k]) out.style[k] = v;
      });
    }
    out.style.design = designId(out.style.design);
    return out;
  }

  function clampText(s, limit) {
    return String(s == null ? '' : s).replace(/\s+/g, ' ').slice(0, limit);
  }

  root.TacState = {
    LS_KEY: LS_KEY,
    LS_CFG: LS_CFG,
    EVENT_NAME: EVENT_NAME,
    CHANNEL: CHANNEL,
    DESC_LIMIT: DESC_LIMIT,
    TITLE_LIMIT: TITLE_LIMIT,
    PRESETS: PRESETS,
    DESIGNS: DESIGNS,
    designId: designId,
    defaultState: defaultState,
    defaultConfig: defaultConfig,
    normalise: normalise,
    clampText: clampText
  };
})(window);
