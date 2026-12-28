/**
 * ============================================================================
 * js/struk.js — Modul Struk & Resi Thermal 58/80mm (gas-struk-resi-printer)
 * Satu render, semua keluaran:
 *  - Pratinjau kertas 1:1 (HTML)
 *  - Cetak Web Bluetooth ESC/POS (chunk 180 byte, jeda 18ms)
 *  - Cetak RawBT Android (intent:base64,...)
 *  - Cetak dialog browser (@page 58/80mm, margin 0)
 *  - Unduh PNG, Salin teks monospace, & WhatsApp
 * ============================================================================
 */
(function (w) {
  'use strict';

  function rp(n) { return 'Rp ' + Math.round(Number(n) || 0).toLocaleString('id-ID'); }
  function ascii(s) {
    return String(s || '').replace(/[^\x20-\x7E]/g, function (c) {
      return (c === '•' || c === '·') ? '-' : '';
    });
  }
  function escHtml(s) {
    return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function modifier(val, mod) {
    var parts = String(mod || '').split(':'), fn = parts[0], arg = parts.slice(1).join(':');
    if (fn === 'rp') return rp(val);
    if (fn === 'angka') return (Number(val) || 0).toLocaleString('id-ID');
    if (fn === 'kapital') return String(val || '').toUpperCase();
    if (fn === 'kecil') return String(val || '').toLowerCase();
    if (fn === 'potong') return String(val || '').slice(0, parseInt(arg, 10) || 20);
    if (fn === 'bawaan') return (val === '' || val === null || val === undefined) ? arg : val;
    if (fn === 'kosong0') return Number(val) === 0 ? '' : val;
    if (fn === 'awal') return val ? (arg + val) : '';
    if (fn === 'akhir') return val ? (val + arg) : '';
    return val;
  }
  function isiToken(line, data) {
    var hadToken = false, allEmpty = true;
    var out = String(line).replace(/\{\{([^}]+)\}\}/g, function (_, expr) {
      hadToken = true;
      var segs = expr.trim().split('|');
      var key = segs[0].trim();
      var val = data[key];
      if (val === undefined) {
        var foundKey = Object.keys(data).find(function (k) { return k.toUpperCase() === key.toUpperCase(); });
        val = foundKey ? data[foundKey] : '';
      }
      for (var i = 1; i < segs.length; i++) val = modifier(val, segs[i].trim());
      if (val !== '' && val !== null && val !== undefined) allEmpty = false;
      return val === undefined || val === null ? '' : String(val);
    });
    if (hadToken && allEmpty && !/\[(LR|[-=]|FEED|CUT|QR|BAR|LOGO)\]/.test(line)) return null;
    return out;
  }

  var StrukEngine = {
    render: function (tplText, data, kolom, opts) {
      opts = opts || {};
      var cols = kolom || 32;
      var rawLines = String(tplText || '').replace(/\r/g, '').split('\n');
      var expanded = [];

      // Ekspansi blok {{#ITEM}} ... {{/ITEM}}
      for (var i = 0; i < rawLines.length; i++) {
        var ln = rawLines[i];
        var mOpen = ln.match(/^\s*\{\{#(\w+)\}\}\s*$/);
        if (mOpen) {
          var key = mOpen[1], inner = [];
          while (++i < rawLines.length && rawLines[i].trim() !== '{{/' + key + '}}') inner.push(rawLines[i]);
          var arr = Array.isArray(data[key]) ? data[key] : [];
          arr.forEach(function (it, idx) {
            var scoped = Object.assign({}, data);
            Object.keys(it).forEach(function (k) { scoped[key + '.' + k] = it[k]; });
            scoped[key + '.NO'] = idx + 1;
            inner.forEach(function (il) { expanded.push({ text: il, scope: scoped }); });
          });
        } else {
          expanded.push({ text: ln, scope: data });
        }
      }

      var lines = [];
      expanded.forEach(function (entry) {
        var ln = entry.text.trim();
        if (!ln || ln.indexOf('//') === 0) return;

        // Parse inline item loop bila satu baris
        var mInline = ln.match(/\{\{#ITEM\}\}(.*)\{\{\/ITEM\}\}/);
        if (mInline && Array.isArray(data.ITEM)) {
          data.ITEM.forEach(function (it, idx) {
            var sc = Object.assign({}, data);
            Object.keys(it).forEach(function (k) { sc['ITEM.' + k] = it[k]; });
            sc['ITEM.NO'] = idx + 1;
            var r = StrukEngine._parseLine(mInline[1], sc, cols, opts);
            if (r) lines.push(r);
          });
          return;
        }
        var parsed = StrukEngine._parseLine(ln, entry.scope, cols, opts);
        if (parsed) lines.push(parsed);
      });

      return { lines: lines, kolom: cols, data: data };
    },

    _parseLine: function (ln, scope, cols, opts) {
      var flags = { align: 'L', bold: false, dbl: false, box: false };
      var s = ln;
      while (true) {
        if (s.indexOf('[C]') === 0) { flags.align = 'C'; s = s.slice(3); }
        else if (s.indexOf('[R]') === 0) { flags.align = 'R'; s = s.slice(3); }
        else if (s.indexOf('[L]') === 0) { flags.align = 'L'; s = s.slice(3); }
        else if (s.indexOf('[B]') === 0) { flags.bold = true; s = s.slice(3); }
        else if (s.indexOf('[2]') === 0) { flags.dbl = true; s = s.slice(3); }
        else if (s.indexOf('[BOX]') === 0) { flags.box = true; s = s.slice(5); }
        else break;
      }
      if (s === '[-]') return { type: 'sep', char: '-' };
      if (s === '[=]') return { type: 'sep', char: '=' };
      if (s === '[FEED]' || s === '[FEED][CUT]') return { type: 'cut', cut: s.indexOf('CUT') > -1 };
      if (s === '[CUT]') return { type: 'cut', cut: true };
      if (s === '[LOGO]') return opts.logo && opts.logoUrl ? { type: 'logo', url: opts.logoUrl } : null;
      if (s.indexOf('[QR]') === 0) {
        if (opts.qr === false) return null;
        var qVal = isiToken(s.slice(4) || '{{URL_VERIFIKASI}}', scope);
        return qVal ? { type: 'qr', value: qVal } : null;
      }
      if (s.indexOf('[BAR]') === 0) {
        var bVal = isiToken(s.slice(5), scope);
        return bVal ? { type: 'bar', value: bVal } : null;
      }
      if (s.indexOf('[LR]') === 0) {
        var parts = s.slice(4).split('||');
        var left = isiToken(parts[0] || '', scope);
        var right = isiToken(parts[1] || '', scope);
        if (left === null && right === null) return null;
        return Object.assign({ type: 'lr', left: left || '', right: right || '' }, flags);
      }
      var text = isiToken(s, scope);
      if (text === null || text === '') return null;
      return Object.assign({ type: 'text', text: text }, flags);
    },

    html: function (hasil) {
      var mmClass = hasil.kolom >= 44 ? 'mm80' : 'mm58';
      var sepLine = function (ch) { return ch.repeat(hasil.kolom); };
      var body = hasil.lines.map(function (l) {
        if (l.type === 'sep') return '<div class="sk-sep">' + sepLine(l.char) + '</div>';
        if (l.type === 'cut') return '<div class="sk-cut">' + (l.cut ? '✂ Potong kertas' : '&nbsp;') + '</div>';
        if (l.type === 'logo') return '<div class="sk-c"><img src="' + escHtml(l.url) + '" style="max-height:48px;filter:grayscale(1);"></div>';
        if (l.type === 'qr') return '<div class="sk-qr" data-qr="' + escHtml(l.value) + '"></div>';
        if (l.type === 'bar') return '<div class="sk-c" style="padding:4px 0;"><div style="letter-spacing:2px;font-weight:700;font-size:11px;">||| || | ||| || ||</div><div style="font-size:10px;">' + escHtml(l.value) + '</div></div>';
        var cls = (l.bold ? 'sk-b ' : '') + (l.dbl ? 'sk-2 ' : '') + (l.box ? 'sk-box ' : '') + (l.align === 'C' ? 'sk-c ' : l.align === 'R' ? 'sk-r ' : '');
        if (l.type === 'lr') {
          return '<div class="sk-lr ' + cls + '"><span>' + escHtml(l.left) + '</span><span>' + escHtml(l.right) + '</span></div>';
        }
        return '<div class="' + cls + '">' + escHtml(l.text) + '</div>';
      }).join('');
      return '<div class="paper ' + mmClass + '">' + body + '</div>';
    },

    teks: function (hasil) {
      var cols = hasil.kolom;
      return hasil.lines.map(function (l) {
        if (l.type === 'sep') return l.char.repeat(cols);
        if (l.type === 'cut') return l.cut ? '- - - - - -' : '';
        if (l.type === 'qr') return '[QR: ' + l.value + ']';
        if (l.type === 'bar') return '[RESI: ' + l.value + ']';
        if (l.type === 'lr') {
          var gap = Math.max(1, cols - l.left.length - l.right.length);
          return ascii(l.left) + ' '.repeat(gap) + ascii(l.right);
        }
        if (l.type === 'text') {
          var t = ascii(l.text);
          if (l.align === 'C') {
            var pad = Math.max(0, Math.floor((cols - t.length) / 2));
            return ' '.repeat(pad) + t;
          }
          if (l.align === 'R') return ' '.repeat(Math.max(0, cols - t.length)) + t;
          return t;
        }
        return '';
      }).filter(Boolean).join('\n');
    },

    /* Byte ESC/POS untuk Web Bluetooth / RawBT */
    escpos: function (hasil, opts) {
      opts = opts || {};
      var bytes = [];
      var push = function () { for (var i = 0; i < arguments.length; i++) bytes.push(arguments[i] & 0xff); };
      var writeStr = function (s) {
        var t = ascii(s);
        for (var i = 0; i < t.length; i++) bytes.push(t.charCodeAt(i));
        bytes.push(0x0A);
      };
      var cols = hasil.kolom;
      push(0x1B, 0x40); // ESC @ Reset
      hasil.lines.forEach(function (l) {
        if (l.type === 'sep') { push(0x1B, 0x61, 0); writeStr(l.char.repeat(cols)); return; }
        if (l.type === 'cut') {
          push(0x1B, 0x64, 3);
          if (l.cut && opts.autoCut !== false) push(0x1D, 0x56, 66, 0);
          return;
        }
        if (l.type === 'qr') {
          // ESC/POS native QR model 2
          var d = ascii(l.value), len = d.length + 3;
          push(0x1B, 0x61, 1);
          push(0x1D, 0x28, 0x6B, 0x04, 0x00, 0x31, 0x41, 0x32, 0x00);
          push(0x1D, 0x28, 0x6B, 0x03, 0x00, 0x31, 0x43, 0x05);
          push(0x1D, 0x28, 0x6B, 0x03, 0x00, 0x31, 0x45, 0x30);
          push(0x1D, 0x28, 0x6B, len & 0xff, (len >> 8) & 0xff, 0x31, 0x50, 0x30);
          for (var i = 0; i < d.length; i++) bytes.push(d.charCodeAt(i));
          push(0x1D, 0x28, 0x6B, 0x03, 0x00, 0x31, 0x51, 0x30);
          push(0x1B, 0x61, 0);
          return;
        }
        push(0x1B, 0x61, l.align === 'C' ? 1 : (l.align === 'R' ? 2 : 0));
        push(0x1B, 0x45, l.bold ? 1 : 0);
        push(0x1D, 0x21, l.dbl ? 0x11 : 0x00);
        push(0x1D, 0x42, l.box ? 1 : 0);
        if (l.type === 'lr') {
          var maxC = l.dbl ? Math.floor(cols / 2) : cols;
          var gap = Math.max(1, maxC - l.left.length - l.right.length);
          writeStr(l.left + ' '.repeat(gap) + l.right);
        } else if (l.type === 'text') {
          writeStr(l.text);
        } else if (l.type === 'bar') {
          writeStr(l.value);
        }
        push(0x1D, 0x42, 0, 0x1D, 0x21, 0, 0x1B, 0x45, 0);
      });
      if (opts.beep) push(0x1B, 0x42, 2, 2);
      push(0x1B, 0x64, 3);
      return Promise.resolve(new Uint8Array(bytes));
    }
  };

  /* Manajemen Template, Web Bluetooth, RawBT & Dialog Browser */
  var BT_CHAR = null;
  var StrukPrinter = {
    templates: [],
    server: {},
    logoUrl: '',
    BT: {
      didukung: function () { return !!(navigator && navigator.bluetooth); },
      terhubung: function () { return !!BT_CHAR; },
      hubungkan: async function () {
        if (!navigator.bluetooth) throw new Error('Browser ini tidak mendukung Web Bluetooth (gunakan Chrome/Edge HTTPS atau RawBT).');
        var dev = await navigator.bluetooth.requestDevice({
          acceptAllDevices: true,
          optionalServices: ['000018f0-0000-1000-8000-00805f9b34fb', '49535343-fe7d-4ae5-8fa9-9fafd205e455']
        });
        var srv = await dev.gatt.connect();
        var services = await srv.getPrimaryServices();
        for (var i = 0; i < services.length; i++) {
          var chars = await services[i].getCharacteristics();
          for (var j = 0; j < chars.length; j++) {
            if (chars[j].properties.write || chars[j].properties.writeWithoutResponse) {
              BT_CHAR = chars[j];
              return dev.name || 'Printer Bluetooth';
            }
          }
        }
        throw new Error('Karakteristik tulis Bluetooth tidak ditemukan pada printer.');
      },
      kirim: async function (uint8) {
        if (!BT_CHAR) await this.hubungkan();
        var CHUNK = 180;
        for (var i = 0; i < uint8.length; i += CHUNK) {
          var slice = uint8.slice(i, i + CHUNK);
          if (BT_CHAR.writeValueWithoutResponse) await BT_CHAR.writeValueWithoutResponse(slice);
          else await BT_CHAR.writeValue(slice);
          await new Promise(function (r) { setTimeout(r, 18); });
        }
      }
    },

    pasang: function (cfg) {
      if (cfg.templates) this.templates = cfg.templates;
      if (cfg.server) this.server = cfg.server;
      if (cfg.logoUrl !== undefined) this.logoUrl = cfg.logoUrl;
    },

    pengaturan: function () {
      var lokal = {};
      try { lokal = JSON.parse(localStorage.getItem('simm_printer_lokal') || '{}'); } catch (e) {}
      return Object.assign({ lebar: 58, metode: 'browser', qr: true, logo: false, rangkap: 1, autoCut: true, beep: false }, this.server, lokal);
    },

    simpanLokal: function (obj) {
      try { localStorage.setItem('simm_printer_lokal', JSON.stringify(obj)); } catch (e) {}
    },

    rawbt: function (uint8) {
      var bin = '';
      for (var i = 0; i < uint8.length; i++) bin += String.fromCharCode(uint8[i]);
      var b64 = btoa(bin);
      var a = document.createElement('a');
      a.href = 'intent:base64,' + b64 + '#Intent;scheme=rawbt;package=ru.a402d.rawbtprinter;end;';
      a.click();
    },

    cetakBrowser: function (hasil) {
      var mm = hasil.kolom >= 44 ? 80 : 58;
      var html = StrukEngine.html(hasil);
      var f = document.createElement('iframe');
      f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
      document.body.appendChild(f);
      var doc = f.contentWindow.document;
      doc.open();
      doc.write('<!doctype html><html><head><style>@page{size:' + mm + 'mm auto;margin:0;}body{margin:0;padding:4mm;font-family:monospace;font-size:11px;}.paper{width:100%!important;box-shadow:none!important;padding:0!important;}.sk-c{text-align:center}.sk-r{text-align:right}.sk-b{font-weight:700}.sk-2{font-size:15px;font-weight:700}.sk-lr{display:flex;justify-content:space-between}.sk-box{background:#000;color:#fff;padding:2px 4px;text-align:center}.sk-cut{border-top:1px dashed #999;margin:6px 0}</style></head><body>' + html + '</body></html>');
      doc.close();
      setTimeout(function () {
        f.contentWindow.focus();
        f.contentWindow.print();
        setTimeout(function () { f.remove(); }, 1500);
      }, 250);
    },

    cetak: async function (hasil, st) {
      st = st || this.pengaturan();
      try {
        if (st.metode === 'bt') {
          var bytes = await StrukEngine.escpos(hasil, st);
          await this.BT.kirim(bytes);
          return { cara: 'Bluetooth ESC/POS' };
        }
        if (st.metode === 'rawbt') {
          var b = await StrukEngine.escpos(hasil, st);
          this.rawbt(b);
          return { cara: 'RawBT Android' };
        }
        this.cetakBrowser(hasil);
        return { cara: 'Dialog Cetak Browser' };
      } catch (err) {
        // Fallback otomatis ke dialog browser (prinsip #6)
        this.cetakBrowser(hasil);
        return { cara: 'Dialog Browser (fallback)', sebab: err.message };
      }
    },

    renderQrInside: function (container) {
      if (!w.QRCode || !container) return;
      container.querySelectorAll('[data-qr]').forEach(function (el) {
        el.innerHTML = '';
        try { new w.QRCode(el, { text: el.getAttribute('data-qr'), width: 108, height: 108 }); } catch (e) {}
      });
    },

    waMonospace: function (hasil, noHp) {
      var teks = '```\n' + StrukEngine.teks(hasil) + '\n```';
      var hp = String(noHp || '').replace(/\D/g, '');
      if (hp.startsWith('0')) hp = '62' + hp.slice(1);
      return 'https://wa.me/' + hp + '?text=' + encodeURIComponent(teks);
    }
  };

  w.StrukEngine = StrukEngine;
  w.StrukPrinter = StrukPrinter;
})(window);
