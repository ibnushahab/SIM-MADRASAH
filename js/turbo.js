/**
 * ============================================================================
 * js/turbo.js — Mesin Kecepatan Frontend (gas-scale-turbo2)
 *  - POST text/plain (tanpa preflight OPTIONS CORS!)
 *  - Penggabung batch per tik (maks. 10 aksi baca = 1 POST)
 *  - SWR cache 30 detik + dedupe in-flight + epoch tulis + _sesudah 1 RTT
 *  - sessionStorage per pengguna (F5 langsung tampil 0 menunggu!)
 *  - Prefetch idle + prefetch niat (hover/touch/focus)
 * ============================================================================
 */
(function (w) {
  'use strict';

  var CFG = w.CONFIG || {};
  var BACA = {};
  var _progCount = 0;

  function jeda(ms) { return new Promise(function (ok) { setTimeout(ok, ms); }); }
  function debounce(fn, ms) {
    var t;
    return function () {
      var a = arguments, s = this;
      clearTimeout(t);
      t = setTimeout(function () { fn.apply(s, a); }, ms);
    };
  }
  function hashData(d) {
    var s = JSON.stringify(d || ''), h = 5381;
    for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
    return h;
  }

  function ApiError(code, message, fields) {
    this.name = 'ApiError';
    this.code = code || 'SERVER';
    this.message = message || 'Terjadi kesalahan.';
    this.fields = fields || null;
  }
  ApiError.prototype = Object.create(Error.prototype);

  /* Bilah progres tipis di atas layar */
  var Muat = {
    el: function () { return document.getElementById('topProgress'); },
    mulai: function () {
      _progCount++;
      var el = this.el();
      if (!el) return;
      el.classList.add('active');
      el.style.width = Math.min(82, 26 + _progCount * 18) + '%';
    },
    selesai: function () {
      _progCount = Math.max(0, _progCount - 1);
      var el = this.el();
      if (!el) return;
      if (_progCount === 0) {
        el.style.width = '100%';
        setTimeout(function () {
          if (_progCount === 0) { el.classList.remove('active'); el.style.width = '0%'; }
        }, 180);
      }
    }
  };

  /* Daftarkan seluruh aksi baca (aman diulang & digabung batch) */
  ('auth.config auth.boot dash.data presensi.list siswa.list kelas.list mutasi.list guru.list rdm.list ' +
   'billing.list billing.eligible billing.pending billing.history billing.receipt discount.list reminder.preview kwitansi.verify ' +
   'notif.config notif.queue wa.device wa.blastList crm.list crm.stats crm.detail crm.duplicates ' +
   'struk.list struk.semua printer.get users.list rbac.list settings.get audit.list backup.list')
    .split(/\s+/).forEach(function (a) { if (a) BACA[a] = 1; });

  var API = {
    token: '',
    lastMs: 0,
    lastCached: false,
    versiServer: '',
    onAuthExpired: null,
    onTokenRenew: null,
    onMetric: null,

    panggil: function (action, payload, o) {
      o = o || {};
      var self = this;
      var bodyPayload = Object.assign({}, payload || {});
      if (o.sesudah) bodyPayload._sesudah = o.sesudah;
      var req = { action: action, token: this.token, payload: bodyPayload };
      if (!o.diam) Muat.mulai();

      return this._kirim(req, o, 0).then(function (res) {
        if (!o.diam) Muat.selesai();
        if (res.tokenBaru) {
          self.token = res.tokenBaru;
          if (self.onTokenRenew) self.onTokenRenew(res.tokenBaru);
        }
        if (res.ms != null) self.lastMs = res.ms;
        self.lastCached = !!res.cached;
        if (res.v) self.versiServer = res.v;
        if (self.onMetric) self.onMetric(res.ms, !!res.cached, action);
        if (res.nq > 0) kurasNotif();

        if (!res.ok) {
          var er = res.error || {};
          if (er.code === 'AUTH_REQUIRED' && action !== 'auth.login' && self.onAuthExpired) {
            self.onAuthExpired(er.message);
          }
          throw new ApiError(er.code, er.message, er.fields);
        }
        if (!BACA[action] && action !== 'batch') {
          Data.setelahTulis(o.sesudah, res.sesudah);
        }
        return o.lengkap ? res : res.data;
      }, function (err) {
        if (!o.diam) Muat.selesai();
        throw err instanceof ApiError ? err : new ApiError('JARINGAN', (err && err.message) || 'Koneksi gagal.');
      });
    },

    _kirim: function (req, o, coba) {
      var self = this;
      var url = (w.CONFIG && w.CONFIG.GAS_API_URL) || CFG.GAS_API_URL || '';
      if (!url || url.indexOf('GANTI_DENGAN') > -1) {
        return Promise.reject(new ApiError('CONFIG', 'URL backend GAS belum diisi di js/config.js.'));
      }
      var ctrl = w.AbortController ? new AbortController() : null;
      var batas = setTimeout(function () { if (ctrl) ctrl.abort(); }, o.batasMs || 45000);
      var bolehUlang = !!BACA[req.action] || req.action === 'batch';

      return fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // WAJIB: bebas preflight CORS!
        body: JSON.stringify(req),
        redirect: 'follow',
        signal: ctrl ? ctrl.signal : undefined
      }).then(function (r) {
        clearTimeout(batas);
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.text();
      }).then(function (txt) {
        try { return JSON.parse(txt); }
        catch (e) { throw new Error('Respons bukan JSON. Periksa URL /exec dan akses "Siapa saja".'); }
      }).then(function (res) {
        if (!res.ok && res.error && res.error.code === 'SERVER_BUSY' && coba < 2) {
          return jeda(650 * (coba + 1)).then(function () { return self._kirim(req, o, coba + 1); });
        }
        return res;
      }, function (err) {
        clearTimeout(batas);
        if (bolehUlang && coba < 2) {
          return jeda(550 * (coba + 1)).then(function () { return self._kirim(req, o, coba + 1); });
        }
        throw new ApiError('JARINGAN', err && err.name === 'AbortError'
          ? 'Server tidak merespons tepat waktu. Silakan coba lagi.'
          : 'Tidak dapat terhubung ke server.');
      });
    },

    hangatkan: function (lingkup) {
      try {
        var url = (w.CONFIG && w.CONFIG.GAS_API_URL) || '';
        if (!url || url.indexOf('GANTI_DENGAN') > -1) return;
        var k = 'simm_warm_' + lingkup;
        var t = +sessionStorage.getItem(k) || 0;
        if (Date.now() - t < 240000) return;
        sessionStorage.setItem(k, String(Date.now()));
        fetch(url + '?w=' + encodeURIComponent(lingkup), { mode: 'no-cors' }).catch(function () {});
      } catch (e) {}
    }
  };

  var kurasNotif = debounce(function () {
    API.panggil('notif.kuras', {}, { diam: true }).catch(function () {});
  }, 600);

  /* Lapisan Cache SWR + Batcher + Epoch + SessionStorage per user */
  var Data = {
    c: {}, inflight: {}, epoch: 0, dipakai: {}, antre: null, SEGAR: 30000, uid: 'anon',
    onRevalidated: null,

    kunci: function (a, p) { return a + '|' + JSON.stringify(p || {}); },

    ambil: function (a, p, o) {
      o = o || {};
      var k = this.kunci(a, p), e = this.c[k], segar = o.ttl == null ? this.SEGAR : o.ttl;
      this.dipakai[k] = 1;
      if (e && !o.paksa && !e.tulis) {
        if (e.basi || (Date.now() - e.t > segar)) this._jaringan(a, p, k, true);
        return Promise.resolve(e.d);
      }
      return this._jaringan(a, p, k, false);
    },

    _jaringan: function (a, p, k, latar) {
      var self = this, ep = this.epoch;
      if (this.inflight[k]) return this.inflight[k];
      var pr = this._antre(a, p, latar).then(function (d) {
        delete self.inflight[k];
        if (ep !== self.epoch && latar) return d;
        var lama = self.c[k], h = hashData(d);
        self.c[k] = { d: d, t: Date.now(), h: h };
        self.simpanSesi();
        if (latar && lama && lama.h !== h && self.dipakai[k] && self.onRevalidated) {
          self.onRevalidated(a);
        }
        return d;
      }, function (er) {
        delete self.inflight[k];
        if (latar) return null;
        throw er;
      });
      this.inflight[k] = pr;
      return pr;
    },

    _antre: function (a, p, diam) {
      var self = this;
      return new Promise(function (ok, gagal) {
        if (!self.antre) {
          self.antre = [];
          setTimeout(function () { self._kirimAntre(); }, 0);
        }
        self.antre.push({ a: a, p: p, ok: ok, gagal: gagal, diam: diam });
      });
    },

    _kirimAntre: function () {
      var q = this.antre;
      this.antre = null;
      while (q && q.length) {
        var paket = q.splice(0, 10);
        if (paket.length === 1) {
          var j = paket[0];
          API.panggil(j.a, j.p, { diam: j.diam }).then(j.ok, j.gagal);
          continue;
        }
        (function (pk) {
          API.panggil('batch', { calls: pk.map(function (x) { return { action: x.a, payload: x.p }; }) },
            { diam: pk.every(function (x) { return x.diam; }) })
            .then(function (hasil) {
              pk.forEach(function (x, i) {
                var r = hasil[i] || {};
                if (r.tokenBaru) { API.token = r.tokenBaru; if (API.onTokenRenew) API.onTokenRenew(r.tokenBaru); }
                if (r.ok) x.ok(r.data);
                else {
                  if (r.error && r.error.code === 'AUTH_REQUIRED' && API.onAuthExpired) API.onAuthExpired(r.error.message);
                  x.gagal(new ApiError((r.error || {}).code, (r.error || {}).message));
                }
              });
            }, function (er) { pk.forEach(function (x) { x.gagal(er); }); });
        })(paket);
      }
    },

    setelahTulis: function (minta, hasil) {
      this.epoch++;
      var self = this;
      Object.keys(this.c).forEach(function (k) { self.c[k].basi = true; self.c[k].tulis = true; });
      (hasil || []).forEach(function (r, i) {
        var q = minta && minta[i];
        if (r && r.ok && q) self.c[self.kunci(q[0], q[1])] = { d: r.data, t: Date.now(), h: hashData(r.data) };
      });
    },

    hapusSemua: function () {
      this.c = {}; this.inflight = {}; this.epoch++;
      try { sessionStorage.removeItem('simm_swr_' + this.uid); } catch (e) {}
    },

    prefetch: function (daftar, segera) {
      var self = this;
      var run = function () {
        (daftar || []).forEach(function (x) {
          var k = self.kunci(x[0], x[1]);
          if (!self.c[k] && !self.inflight[k]) self._jaringan(x[0], x[1] || {}, k, true);
        });
      };
      if (segera) run();
      else if (w.requestIdleCallback) w.requestIdleCallback(run, { timeout: 2200 });
      else setTimeout(run, 800);
    },

    simpanSesi: debounce(function () {
      try {
        var o = {};
        Object.keys(Data.c).sort(function (a, b) { return Data.c[b].t - Data.c[a].t; })
          .slice(0, 30).forEach(function (k) { o[k] = Data.c[k]; });
        sessionStorage.setItem('simm_swr_' + Data.uid, JSON.stringify(o));
      } catch (e) {}
    }, 1000),

    pulihkanSesi: function () {
      try {
        var o = JSON.parse(sessionStorage.getItem('simm_swr_' + this.uid) || '{}');
        Object.keys(o).forEach(function (k) { o[k].basi = true; Data.c[k] = o[k]; });
      } catch (e) {}
    }
  };

  w.Turbo = {
    API: API,
    Data: Data,
    Q: function (a, p, o) { return Data.ambil(a, p, o); },
    T: function (a, p, o) { return API.panggil(a, p, o); },
    debounce: debounce,
    hashData: hashData,
    ApiError: ApiError
  };
})(window);
