/* ---------------------------------------------------------------------------
   obs-ws.js — minimal obs-websocket v5 client (no dependencies).

   obs-websocket ships inside OBS 28+, so this needs nothing installed. We use
   it for two things:

     1. CallVendorRequest → vendor "obs-browser", request "emit_event".
        OBS then dispatches a real DOM CustomEvent inside *every* browser
        source. That is how the dock reaches the banner without a web server,
        without touching the source URL, and without a refresh.
     2. Reading the scene list and (optionally) toggling the banner's scene
        item, so the operator can target a specific scene.

   Protocol ops used: 0 Hello, 1 Identify, 2 Identified, 5 Event, 6 Request,
   7 RequestResponse.
   --------------------------------------------------------------------------- */
(function (root) {
  'use strict';

  var OP = { HELLO: 0, IDENTIFY: 1, IDENTIFIED: 2, EVENT: 5, REQUEST: 6, RESPONSE: 7 };

  function ObsWs() {
    this.ws = null;
    this.status = 'idle';        // idle | connecting | identifying | ready | error | closed
    this.lastError = '';
    this.seq = 0;
    this.pending = {};           // requestId -> {resolve, reject, timer}
    this.handlers = { status: [], event: [] };
    this.retryMs = 2000;
    this._retryTimer = null;
    this._wanted = false;
    this._cfg = null;
  }

  ObsWs.prototype.on = function (kind, fn) {
    if (this.handlers[kind]) this.handlers[kind].push(fn);
    return this;
  };

  ObsWs.prototype._emit = function (kind, payload) {
    (this.handlers[kind] || []).forEach(function (fn) {
      try { fn(payload); } catch (e) { /* a bad listener must not kill the socket */ }
    });
  };

  ObsWs.prototype._setStatus = function (s, err) {
    if (this.status === s && !err) return;
    this.status = s;
    this.lastError = err || '';
    this._emit('status', { status: s, error: this.lastError });
  };

  ObsWs.prototype.connect = function (cfg) {
    this._cfg = cfg || this._cfg;
    this._wanted = true;
    this._open();
  };

  ObsWs.prototype.disconnect = function () {
    this._wanted = false;
    clearTimeout(this._retryTimer);
    if (this.ws) {
      try { this.ws.close(); } catch (e) {}
      this.ws = null;
    }
    this._failAllPending('disconnected');
    this._setStatus('closed');
  };

  ObsWs.prototype.isReady = function () { return this.status === 'ready'; };

  ObsWs.prototype._open = function () {
    var self = this, cfg = this._cfg;
    clearTimeout(this._retryTimer);
    if (this.ws) { try { this.ws.close(); } catch (e) {} this.ws = null; }

    var url = 'ws://' + (cfg.obsHost || '127.0.0.1') + ':' + (cfg.obsPort || 4455);
    this._setStatus('connecting');

    var ws;
    try { ws = new WebSocket(url); }
    catch (e) { this._setStatus('error', 'Bad address'); this._scheduleRetry(); return; }
    this.ws = ws;

    ws.onopen = function () { self._setStatus('identifying'); };

    ws.onmessage = function (msg) {
      var data;
      try { data = JSON.parse(msg.data); } catch (e) { return; }
      self._handle(data);
    };

    ws.onerror = function () {
      // Chromium hides the reason; the common causes are "server not running"
      // and "WebSocket server disabled in OBS".
      self._setStatus('error', 'Cannot reach obs-websocket');
    };

    ws.onclose = function (ev) {
      self._failAllPending('socket closed');
      if (self.status !== 'error') {
        // 4009 is obs-websocket's "authentication failed".
        self._setStatus('error', ev && ev.code === 4009 ? 'Wrong password' : 'Disconnected');
      }
      self._scheduleRetry();
    };
  };

  ObsWs.prototype._scheduleRetry = function () {
    var self = this;
    if (!this._wanted) return;
    clearTimeout(this._retryTimer);
    this._retryTimer = setTimeout(function () { self._open(); }, this.retryMs);
  };

  ObsWs.prototype._handle = function (m) {
    var self = this;
    if (m.op === OP.HELLO) {
      var ident = { rpcVersion: 1, eventSubscriptions: 0 };
      var a = m.d && m.d.authentication;
      if (a) {
        var pass = (this._cfg && this._cfg.obsPassword) || '';
        var secret = root.TacSha.sha256b64(pass + a.salt);
        ident.authentication = root.TacSha.sha256b64(secret + a.challenge);
      }
      this._send({ op: OP.IDENTIFY, d: ident });
      return;
    }
    if (m.op === OP.IDENTIFIED) { this._setStatus('ready'); return; }
    if (m.op === OP.EVENT) { this._emit('event', m.d); return; }
    if (m.op === OP.RESPONSE) {
      var d = m.d || {}, p = this.pending[d.requestId];
      if (!p) return;
      delete this.pending[d.requestId];
      clearTimeout(p.timer);
      if (d.requestStatus && d.requestStatus.result) p.resolve(d.responseData || {});
      else p.reject(new Error((d.requestStatus && d.requestStatus.comment) || 'Request failed'));
    }
  };

  ObsWs.prototype._send = function (obj) {
    if (!this.ws || this.ws.readyState !== 1) return false;
    try { this.ws.send(JSON.stringify(obj)); return true; }
    catch (e) { return false; }
  };

  ObsWs.prototype._failAllPending = function (why) {
    var ids = Object.keys(this.pending), self = this;
    ids.forEach(function (id) {
      var p = self.pending[id];
      delete self.pending[id];
      clearTimeout(p.timer);
      p.reject(new Error(why));
    });
  };

  ObsWs.prototype.request = function (type, data) {
    var self = this;
    return new Promise(function (resolve, reject) {
      if (self.status !== 'ready') { reject(new Error('not connected')); return; }
      var id = 'r' + (++self.seq);
      var timer = setTimeout(function () {
        delete self.pending[id];
        reject(new Error('timeout'));
      }, 4000);
      self.pending[id] = { resolve: resolve, reject: reject, timer: timer };
      var ok = self._send({ op: OP.REQUEST, d: { requestType: type, requestId: id, requestData: data || {} } });
      if (!ok) {
        delete self.pending[id];
        clearTimeout(timer);
        reject(new Error('send failed'));
      }
    });
  };

  /* Fire a DOM CustomEvent inside every OBS browser source. */
  ObsWs.prototype.emitToBrowserSources = function (eventName, payload) {
    return this.request('CallVendorRequest', {
      vendorName: 'obs-browser',
      requestType: 'emit_event',
      requestData: { event_name: eventName, event_data: payload }
    });
  };

  ObsWs.prototype.getScenes = function () {
    return this.request('GetSceneList').then(function (r) {
      return (r.scenes || []).map(function (s) { return s.sceneName; }).reverse();
    });
  };

  /* Enable/disable the banner's item in a scene. Resolves false when the
     source simply is not in that scene — that is a normal condition, not a bug. */
  ObsWs.prototype.setSourceEnabled = function (sceneName, sourceName, enabled) {
    var self = this;
    return this.request('GetSceneItemId', { sceneName: sceneName, sourceName: sourceName })
      .then(function (r) {
        return self.request('SetSceneItemEnabled', {
          sceneName: sceneName, sceneItemId: r.sceneItemId, sceneItemEnabled: !!enabled
        }).then(function () { return true; });
      })
      .catch(function () { return false; });
  };

  root.ObsWs = ObsWs;
})(window);
