/* ---------------------------------------------------------------------------
   bus.js — the transport layer between the dock and the banner.

   There is no single channel that is guaranteed to work in every OBS setup, so
   the bus publishes on all of them at once and the receiver de-duplicates by
   revision number. Whichever path is alive wins; the others are harmless.

     A. obs-browser custom event  (dock -> obs-websocket -> every browser source)
        The primary path in OBS. Needs no web server and never touches the
        source URL, so the banner updates without a refresh.
     B. BroadcastChannel         (same-origin contexts in the same browser)
     C. localStorage + polling   (same-origin, and it persists the last state so
        a reopened banner comes back exactly as it was)
     D. postMessage              (the dock's live preview iframe)

   Receivers are idempotent: a state whose rev is not newer than the one already
   applied is dropped. That is what stops a duplicate SHOW from re-animating a
   banner that is already up.
   --------------------------------------------------------------------------- */
(function (root) {
  'use strict';

  var S = root.TacState;

  /* ---------------------------- receiver ---------------------------------- */

  function BusReceiver(onState) {
    var self = this;
    this.onState = onState;
    this.lastRev = -1;
    this.sources = {};                 // which transports have actually delivered

    // A. obs-browser custom event, dispatched by OBS into this source.
    window.addEventListener(S.EVENT_NAME, function (ev) {
      var d = ev && ev.detail;
      if (typeof d === 'string') { try { d = JSON.parse(d); } catch (e) { return; } }
      self._accept(d, 'obs');
    });

    // B. BroadcastChannel.
    try {
      this.bc = new BroadcastChannel(S.CHANNEL);
      this.bc.onmessage = function (ev) { self._accept(ev.data, 'bc'); };
    } catch (e) { this.bc = null; }

    // C. localStorage: the storage event plus a slow poll, because the event
    //    does not fire in every embedded-Chromium configuration.
    window.addEventListener('storage', function (ev) {
      if (ev.key === S.LS_KEY) self._readLs();
    });
    this._pollTimer = setInterval(function () { self._readLs(); }, 250);

    // D. postMessage from the parent dock (live preview iframe).
    window.addEventListener('message', function (ev) {
      var d = ev.data;
      if (d && d.__tacBanner) self._accept(d.payload, 'pm');
    });

    this._readLs();                    // restore whatever was last on screen
  }

  BusReceiver.prototype._readLs = function () {
    var raw;
    try { raw = localStorage.getItem(S.LS_KEY); } catch (e) { return; }
    if (!raw) return;
    var d;
    try { d = JSON.parse(raw); } catch (e) { return; }
    this._accept(d, 'ls');
  };

  BusReceiver.prototype._accept = function (data, via) {
    if (!data || typeof data !== 'object') return;
    if (typeof data.rev !== 'number' || data.rev <= this.lastRev) return;   // idempotent
    this.lastRev = data.rev;
    this.sources[via] = true;
    this.onState(S.normalise(data), via);
  };

  /* ---------------------------- publisher --------------------------------- */

  function BusPublisher(obs) {
    this.obs = obs;                    // an ObsWs instance, may be unconnected
    this.targets = [];                 // extra windows for postMessage (preview)
    try { this.bc = new BroadcastChannel(S.CHANNEL); } catch (e) { this.bc = null; }
  }

  BusPublisher.prototype.addTarget = function (win) {
    if (win && this.targets.indexOf(win) === -1) this.targets.push(win);
  };

  /* publish(state) sends the same state everywhere.
     publish(state, previewState) sends previewState to the postMessage targets
     instead - that is how the dock's preview shows the banner while the real
     source is still off air. previewState must carry a rev of state.rev + 0.5
     so it beats the broadcast/localStorage copy of the real state regardless of
     which transport happens to deliver first. */
  BusPublisher.prototype.publish = function (state, previewState) {
    // C. persist first, so a banner loading a moment from now is already correct.
    try { localStorage.setItem(S.LS_KEY, JSON.stringify(state)); } catch (e) {}

    // B.
    if (this.bc) { try { this.bc.postMessage(state); } catch (e) {} }

    // D.
    var msg = { __tacBanner: true, payload: previewState || state };
    this.targets.forEach(function (w) {
      try { w.postMessage(msg, '*'); } catch (e) {}
    });

    // A. the path that actually reaches an OBS browser source.
    if (this.obs && this.obs.isReady()) {
      this.obs.emitToBrowserSources(S.EVENT_NAME, state).catch(function () {});
    }
  };

  root.TacBus = { Receiver: BusReceiver, Publisher: BusPublisher };
})(window);
