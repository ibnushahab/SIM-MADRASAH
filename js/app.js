/**
 * ============================================================================
 * js/app.js — Aplikasi Utama SIM Madrasah Terpadu v2.0 (PWA + Turbo2)
 * ============================================================================
 */
(function (w) {
  'use strict';

  var { API, Data, Q, T, debounce, hashData } = w.Turbo;
  var TOKEN_KEY = 'simm_pwa_token_v2';
  var BOOT_KEY = 'simm_pwa_boot_v2';

  var S = {
    boot: null,
    sec: 'dashboard',
    seq: 0,
    tgTab: 'list',
    nfTab: 'blast',
    stTab: 'editor',
    cache: { dash: null, pre: [], billing: null, siswa: [], rdm: [], mutasi: [], crm: [], crmStats: null, notifCfg: null, queue: [], blasts: [], users: [], rbac: [], audit: [], backups: [] },
    blastBatch: 20,
    blastAudience: [],
    selectedCrm: new Set(),
    charts: {}
  };

  /* ---------- Util ---------- */
  function esc(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function rp(n) { return 'Rp ' + Math.round(Number(n) || 0).toLocaleString('id-ID'); }
  function fmtDate(s) { return s ? String(s).slice(0, 10) : '-'; }
  function today() { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function ym() { return today().slice(0, 7); }
  function initials(n) { var p = String(n || 'SM').trim().split(/\s+/); return ((p[0] || '')[0] || 'S').toUpperCase() + ((p[1] || p[0] || '')[1] || '').toUpperCase(); }
  function icons() { if (w.lucide) w.lucide.createIcons(); }
  function kelasNm(id) { var k = ((S.boot && S.boot.kelas) || []).find(x => x.id === id); return k ? k.NamaKelas : (id || '-'); }
  function guruNm(id) { var g = ((S.boot && S.boot.guru) || []).find(x => x.id === id); return g ? g.NamaGuru : (id || '-'); }
  function siswaObj(id) { return (S.cache.siswa || []).find(x => x.id === id) || null; }
  function badge(st) {
    var s = String(st || '');
    if (['Hadir','Lunas','Aktif','Divalidasi','Terverifikasi','Terdaftar','Terkirim','Selesai','Gratis','BACKUP','SETUP'].includes(s)) return `<span class="badge badge-ok">${esc(s)}</span>`;
    if (['Terlambat','Cicilan','Menunggu','Menunggu Verifikasi','Mutasi Keluar','Berjalan','UPDATE'].includes(s)) return `<span class="badge badge-warn">${esc(s)}</span>`;
    if (['Alpha','Belum Bayar','Nonaktif','Ditolak','Gagal','Tidak Terdaftar','DELETE','Dihentikan'].includes(s)) return `<span class="badge badge-err">${esc(s)}</span>`;
    if (['Izin','Sakit','Lulus','Mutasi Masuk','Antri','CREATE','IMPORT'].includes(s)) return `<span class="badge badge-info">${esc(s)}</span>`;
    return `<span class="badge badge-muted">${esc(s || '-')}</span>`;
  }
  function toast(msg, type) {
    var c = document.getElementById('toastContainer'), el = document.createElement('div');
    el.className = 'toast ' + (type || 'info');
    el.textContent = msg;
    c.appendChild(el);
    setTimeout(() => { el.style.opacity = '0'; setTimeout(() => el.remove(), 220); }, 3400);
  }
  function modal(id, title, body, footer, size) {
    if (id === 'genericModal') {
      document.getElementById('genericModalBox').className = 'modal-box ' + (size || '');
      document.getElementById('genericModalTitle').textContent = title;
      document.getElementById('genericModalBody').innerHTML = body;
      document.getElementById('genericModalFooter').innerHTML = footer || '<button class="btn btn-outline" onclick="App.closeModal(\'genericModal\')">Tutup</button>';
    } else {
      document.getElementById('previewModalTitle').textContent = title;
      document.getElementById('previewModalBody').innerHTML = body;
      document.getElementById('previewModalFooter').innerHTML = footer || '<button class="btn btn-outline" onclick="App.closeModal(\'previewModal\')">Tutup</button>';
    }
    document.getElementById(id).classList.add('open');
    icons();
  }
  function closeModal(id) { document.getElementById(id).classList.remove('open'); }
  function perm(mod, act) {
    if (!S.boot || !S.boot.me) return false;
    if (S.boot.me.role === 'SA') return true;
    var p = (S.boot.permissions || {})[mod];
    return !!(p && p[act]);
  }
  function xlsxDownload(rows, file, sheet) {
    if (!w.XLSX) return toast('Library Excel belum termuat.', 'error');
    var wb = w.XLSX.utils.book_new();
    w.XLSX.utils.book_append_sheet(wb, w.XLSX.utils.json_to_sheet(rows.length ? rows : [{ Info: 'Kosong' }]), (sheet || 'Data').slice(0, 31));
    w.XLSX.writeFile(wb, file);
    toast('Unduh ' + file + ' berhasil.', 'success');
  }

  /* ---------- PWA Install & Service Worker ---------- */
  var _deferredPrompt = null;
  if ('serviceWorker' in navigator) {
    w.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    });
  }
  w.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    _deferredPrompt = e;
    document.getElementById('btnInstallPwa').classList.remove('hidden');
    document.getElementById('btnInstallLogin').classList.remove('hidden');
  });
  function installPwa() {
    if (!_deferredPrompt) return toast('Buka menu browser → Tambahkan ke Layar Utama.', 'info');
    _deferredPrompt.prompt();
    _deferredPrompt.userChoice.then(() => { _deferredPrompt = null; document.getElementById('btnInstallPwa').classList.add('hidden'); });
  }

  /* ---------- Init, Tema, API Hooks & F5 Instant Restore ---------- */
  function init() {
    var th = localStorage.getItem('simm_theme_v2') || 'light';
    document.documentElement.setAttribute('data-theme', th);
    document.getElementById('themeIco').setAttribute('data-lucide', th === 'dark' ? 'sun' : 'moon');
    icons();

    API.onTokenRenew = (t) => { sessionStorage.setItem(TOKEN_KEY, t); localStorage.setItem(TOKEN_KEY, t); };
    API.onAuthExpired = (m) => { toast(m || 'Sesi berakhir.', 'warning'); logout(); };
    API.onMetric = (ms, cached) => {
      var chip = document.getElementById('rttChip');
      if (chip) { chip.classList.remove('hidden'); chip.textContent = (cached ? '⚡ ' : '') + ms + ' ms'; }
    };
    Data.onRevalidated = () => { renderCurrent(false); };

    // Cek verifikasi QR publik (#kwitansi=...)
    if (w.location.hash.indexOf('#kwitansi=') === 0) {
      var kode = decodeURIComponent(w.location.hash.slice(10));
      document.getElementById('loginView').classList.add('hidden');
      document.getElementById('verifyView').classList.remove('hidden');
      API.panggil('kwitansi.verify', { kode }).then(res => {
        var el = document.getElementById('verifyBody');
        if (res.valid) {
          el.innerHTML = `<div class="badge badge-ok" style="font-size:13px;margin-bottom:12px;">${esc(res.status)} — TERVERIFIKASI HMAC</div>
            <div style="text-align:left;background:var(--bg-surface-alt);padding:14px;border-radius:12px;line-height:1.8;">
            <div><strong>Lembaga:</strong> ${esc(res.institusi)}</div>
            <div><strong>No. Kwitansi:</strong> <code>${esc(res.noKwitansi)}</code></div>
            <div><strong>Nama:</strong> ${esc(res.nama)}</div>
            <div><strong>Tanggal:</strong> ${esc(res.tanggal)} (${esc(res.metode)})</div>
            <div><strong>Total:</strong> <strong>${rp(res.total)}</strong> (${res.jumlahItem} item)</div>
            <div><strong>Diverifikasi oleh:</strong> ${esc(res.verifiedBy)}</div></div>`;
        } else {
          el.innerHTML = `<div class="badge badge-err" style="margin-bottom:10px;">${esc(res.status)}</div><p>${esc(res.message)}</p>`;
        }
      }).catch(err => { document.getElementById('verifyBody').textContent = err.message; });
      return;
    }

    // Hangatkan backend saat layar login tampil (Turbo2 §4.7)
    API.hangatkan('admin');

    // Prefetch saat kursor/jari mendekati tombol menu (Turbo2 §4.4)
    var niat = {};
    ['mouseover', 'touchstart', 'focusin'].forEach(ev => {
      document.addEventListener(ev, (e) => {
        var b = e.target.closest && e.target.closest('[data-sec]');
        if (!b || !API.token) return;
        var sec = b.getAttribute('data-sec');
        if (Date.now() - (niat[sec] || 0) < 30000) return;
        niat[sec] = Date.now();
        var reqs = secReqs(sec);
        if (reqs.length) Data.prefetch(reqs, true);
      }, { passive: true });
    });

    // F5 tanpa menunggu: pulihkan boot & SWR dari sessionStorage
    var tok = sessionStorage.getItem(TOKEN_KEY) || localStorage.getItem(TOKEN_KEY);
    var savedBoot = null;
    try { savedBoot = JSON.parse(sessionStorage.getItem(BOOT_KEY) || 'null'); } catch (e) {}
    if (tok && savedBoot && savedBoot.me) {
      API.token = tok;
      Data.uid = savedBoot.me.id;
      Data.pulihkanSesi();
      applyBoot(savedBoot);
      enterShell();
      go('dashboard');
      // Segarkan boot diam-diam
      API.panggil('auth.boot', {}, { diam: true }).then(b => {
        if (hashData(b) !== hashData(savedBoot)) { applyBoot(b); }
      }).catch(() => {});
    } else if (tok) {
      API.token = tok;
      T('auth.boot').then(b => { applyBoot(b); enterShell(); go('dashboard'); }).catch(() => logout());
    }
  }

  function secReqs(sec) {
    if (sec === 'dashboard') return [['dash.data', {}]];
    if (sec === 'presensi') return [['presensi.list', {}]];
    if (sec === 'tagihan') return [['billing.list', {}], ['siswa.list', {}]];
    if (sec === 'buku_induk') return [['siswa.list', {}]];
    if (sec === 'rdm') return [['rdm.list', {}], ['siswa.list', {}]];
    if (sec === 'kelas_mutasi') return [['kelas.list', {}], ['mutasi.list', {}], ['siswa.list', {}]];
    if (sec === 'notifikasi') return [['notif.config', {}], ['notif.queue', {}], ['wa.blastList', {}]];
    if (sec === 'crm') return [['crm.list', {}], ['crm.stats', {}]];
    if (sec === 'users_rbac') return [['users.list', {}], ['rbac.list', {}]];
    if (sec === 'audit_backup') return [['audit.list', {}], ['backup.list', {}]];
    return [];
  }

  function handleLogin(e) {
    e.preventDefault();
    var u = document.getElementById('loginUser').value.trim();
    var p = document.getElementById('loginPass').value;
    var btn = document.getElementById('btnLogin'), al = document.getElementById('loginAlert');
    al.classList.add('hidden');
    btn.disabled = true; btn.innerHTML = '<span>Memverifikasi...</span>';

    Data.hapusSemua();
    // Turbo2 [perbaikan]: Login + auth.boot + dash.data dalam SATU panggilan!
    T('auth.login', { username: u, password: p }, {
      lengkap: true,
      sesudah: [['auth.boot', {}], ['dash.data', {}]]
    }).then(res => {
      btn.disabled = false; btn.innerHTML = '<span>Masuk ke Dashboard</span><i data-lucide="arrow-right"></i>'; icons();
      API.token = res.data.token;
      sessionStorage.setItem(TOKEN_KEY, res.data.token);
      localStorage.setItem(TOKEN_KEY, res.data.token);
      Data.uid = res.data.me.id;

      var sBoot = res.sesudah && res.sesudah[0];
      var sDash = res.sesudah && res.sesudah[1];
      if (sDash && sDash.ok) S.cache.dash = sDash.data;
      if (sBoot && sBoot.ok) {
        applyBoot(sBoot.data); enterShell(); go('dashboard');
        toast('Selamat datang, ' + sBoot.data.me.nama + '!', 'success');
      } else {
        T('auth.boot').then(b => { applyBoot(b); enterShell(); go('dashboard'); });
      }
      // Idle prefetch menu utama
      Data.prefetch([['billing.list', {}], ['siswa.list', {}], ['presensi.list', {}], ['crm.stats', {}]]);
    }).catch(err => {
      btn.disabled = false; btn.innerHTML = '<span>Masuk ke Dashboard</span><i data-lucide="arrow-right"></i>'; icons();
      al.textContent = err.message || 'Gagal login.';
      al.classList.remove('hidden');
    });
  }

  function logout() {
    Data.hapusSemua();
    API.token = '';
    S.boot = null;
    sessionStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(BOOT_KEY);
    localStorage.removeItem(TOKEN_KEY);
    document.getElementById('appShell').classList.add('hidden');
    document.getElementById('mobileBottomNav').classList.add('hidden');
    document.getElementById('loginView').classList.remove('hidden');
    document.getElementById('loginPass').value = '';
  }

  function applyBoot(b) {
    S.boot = b;
    try { sessionStorage.setItem(BOOT_KEY, JSON.stringify(b)); } catch (e) {}
    var br = b.branding || {};
    document.getElementById('sbSub').textContent = br.NAMA_MADRASAH || 'Madrasah';
    document.getElementById('loginTitle').textContent = br.NAMA_MADRASAH || 'SIM Madrasah Terpadu';
    if (br.LOGO_URL) {
      document.getElementById('sbLogo').innerHTML = `<img src="${esc(br.LOGO_URL)}" alt="Logo">`;
      document.getElementById('loginLogo').innerHTML = `<img src="${esc(br.LOGO_URL)}" alt="Logo">`;
    }
    document.getElementById('topName').textContent = b.me.nama;
    document.getElementById('topRole').textContent = b.me.roleLabel || b.me.role;
    document.getElementById('topAvatar').textContent = initials(b.me.nama);
    document.getElementById('heroGreet').textContent = 'Halo, ' + b.me.nama;
    document.getElementById('heroSub').textContent = `${br.NAMA_MADRASAH || ''} • TA ${br.TA_AKTIF || '2026/2027'} ${br.SEMESTER_AKTIF || 'Ganjil'}`;

    var bv = document.getElementById('badgeVerif'), ba = document.getElementById('badgeAntri');
    if (b.badge && b.badge.pendingVerif > 0) { bv.textContent = b.badge.pendingVerif; bv.classList.remove('hidden'); } else bv.classList.add('hidden');
    if (b.badge && b.badge.antrianNotif > 0) { ba.textContent = b.badge.antrianNotif; ba.classList.remove('hidden'); } else ba.classList.add('hidden');

    document.querySelectorAll('#sidebarNav .nav-item').forEach(btn => {
      btn.classList.toggle('hidden', !perm(btn.dataset.sec, 'view'));
    });

    if (w.StrukPrinter && b.struk) {
      w.StrukPrinter.pasang({ templates: b.struk.templates, server: b.struk.printer, logoUrl: br.LOGO_URL || '' });
    }

    var kOpts = '<option value="">Semua Kelas</option>' + (b.kelas || []).map(k => `<option value="${esc(k.id)}">${esc(k.NamaKelas)}</option>`).join('');
    ['dFilterKelas', 'swKelas', 'rdmKelas'].forEach(id => {
      var el = document.getElementById(id); if (el) el.innerHTML = kOpts;
    });
    if (!document.getElementById('dFilterStart').value) document.getElementById('dFilterStart').value = ym() + '-01';
    if (!document.getElementById('dFilterEnd').value) document.getElementById('dFilterEnd').value = today();
    if (!document.getElementById('preMonth').value) document.getElementById('preMonth').value = ym();
  }

  function enterShell() {
    document.getElementById('loginView').classList.add('hidden');
    document.getElementById('appShell').classList.remove('hidden');
    document.getElementById('mobileBottomNav').classList.remove('hidden');
    icons();
  }

  function go(sec) {
    S.sec = sec; S.seq++;
    document.querySelectorAll('.app-section').forEach(s => s.classList.remove('active'));
    var el = document.getElementById('sec-' + sec);
    if (el) el.classList.add('active');
    document.querySelectorAll('[data-sec]').forEach(b => b.classList.toggle('active', b.dataset.sec === sec));
    closeMobileSidebar();
    renderCurrent(false);
    icons();
  }

  function refreshCurrent(paksa) {
    var btn = document.getElementById('btnRefresh');
    if (btn) btn.classList.add('spinning');
    var reqs = secReqs(S.sec);
    Promise.all(reqs.map(r => Q(r[0], Object.assign({}, r[1], paksa ? { _fresh: true } : {}), { paksa: !!paksa })))
      .then(() => { if (btn) btn.classList.remove('spinning'); renderCurrent(false); if (paksa) toast('Data segar dari server.', 'success'); })
      .catch(err => { if (btn) btn.classList.remove('spinning'); toast(err.message, 'error'); });
  }

  function renderCurrent() {
    var mySeq = S.seq;
    if (S.sec === 'dashboard') {
      Q('dash.data', {}).then(d => { if (S.seq !== mySeq || !d) return; S.cache.dash = d; S.cache.siswa = d.siswa || []; renderDashboard(); });
    } else if (S.sec === 'presensi') {
      Q('presensi.list', {}).then(d => { if (S.seq !== mySeq || !d) return; S.cache.pre = d; renderPresensi(); });
    } else if (S.sec === 'tagihan') {
      Promise.all([Q('billing.list', {}), Q('siswa.list', {})]).then(([b, sw]) => { if (S.seq !== mySeq || !b) return; S.cache.billing = b; S.cache.siswa = sw || []; renderTagihan(); });
    } else if (S.sec === 'struk') {
      renderStrukPage();
    } else if (S.sec === 'buku_induk') {
      Q('siswa.list', {}).then(d => { if (S.seq !== mySeq || !d) return; S.cache.siswa = d; renderSiswa(); });
    } else if (S.sec === 'rdm') {
      Promise.all([Q('rdm.list', {}), Q('siswa.list', {})]).then(([r, sw]) => { if (S.seq !== mySeq || !r) return; S.cache.rdm = r; S.cache.siswa = sw || []; renderRdm(); });
    } else if (S.sec === 'kelas_mutasi') {
      Promise.all([Q('kelas.list', {}), Q('mutasi.list', {}), Q('siswa.list', {})]).then(([k, m, sw]) => {
        if (S.seq !== mySeq) return;
        if (k) S.boot.kelas = k; S.cache.mutasi = m || []; S.cache.siswa = sw || []; renderKelasMutasi();
      });
    } else if (S.sec === 'notifikasi') {
      Promise.all([Q('notif.config', {}), Q('notif.queue', {}), Q('wa.blastList', {})]).then(([c, q, bl]) => {
        if (S.seq !== mySeq) return;
        S.cache.notifCfg = c; S.cache.queue = q || []; S.cache.blasts = bl || []; renderNotifikasi();
      });
    } else if (S.sec === 'crm') {
      Promise.all([Q('crm.list', {}), Q('crm.stats', {})]).then(([l, st]) => {
        if (S.seq !== mySeq) return;
        S.cache.crm = l || []; S.cache.crmStats = st; renderCrm();
      });
    } else if (S.sec === 'guru') {
      Q('guru.list', {}).then(d => { if (d) { S.boot.guru = d; renderGuru(); } });
    } else if (S.sec === 'users_rbac') {
      Promise.all([Q('users.list', {}), Q('rbac.list', {})]).then(([u, r]) => { S.cache.users = u || []; S.cache.rbac = r || []; renderUsersRbac(); });
    } else if (S.sec === 'master_kop') {
      renderMasterKop();
    } else if (S.sec === 'audit_backup') {
      Promise.all([Q('audit.list', {}), Q('backup.list', {})]).then(([a, bk]) => { S.cache.audit = a || []; S.cache.backups = bk || []; renderAuditBackup(); });
    }
  }

  /* ---------- DASHBOARD 12 KPI + 3 CHARTS ---------- */
  function renderDashboard() {
    var d = S.cache.dash; if (!d) return;
    var kls = document.getElementById('dFilterKelas').value;
    var ds = document.getElementById('dFilterStart').value, de = document.getElementById('dFilterEnd').value;
    var sw = (d.siswa || []).filter(s => !kls || s.KelasID === kls);
    var tg = (d.tagihan || []).filter(t => !kls || t.KelasID === kls);
    var pre = (d.presensi || []).filter(p => (!ds || p.Tanggal >= ds) && (!de || p.Tanggal <= de));
    var pby = (d.pembayaran || []).filter(b => b.Status === 'Terverifikasi' && (!ds || b.TanggalBayar >= ds) && (!de || b.TanggalBayar <= de));
    var rdm = (d.rdm || []).filter(r => !kls || r.KelasID === kls);
    var tdy = today();

    var preT = (d.presensi || []).filter(p => p.Tanggal === tdy);
    var hT = preT.filter(p => p.Status === 'Hadir' || p.Status === 'Terlambat').length;
    var pctH = preT.length ? Math.round((hT / preT.length) * 1000) / 10 : 0;
    var tunggakan = tg.filter(t => ['Belum Bayar','Terlambat','Menunggu Verifikasi'].includes(t.Status)).reduce((s, t) => s + (Number(t.Jumlah) || 0), 0);
    var kasMasuk = pby.reduce((s, b) => s + (Number(b.Jumlah) || 0), 0);
    var pendingGrup = new Set((d.pembayaran || []).filter(b => b.Status === 'Menunggu').map(b => b.GrupBayar)).size;
    var overdue = tg.filter(t => t.Status === 'Terlambat' || (t.Status === 'Belum Bayar' && t.JatuhTempo < tdy)).length;
    var rdmWait = new Set(rdm.filter(r => r.StatusValidasi !== 'Divalidasi').map(r => r.KelasID)).size;

    var kpis = [
      ['Total Siswa', sw.length, 'graduation-cap', 'lime', 'buku_induk'],
      ['Siswa Aktif', sw.filter(s => s.Status === 'Aktif').length, 'user-check', 'mint', 'buku_induk'],
      ['Mutasi Tercatat', (d.mutasi || []).length, 'user-plus', 'blue', 'kelas_mutasi'],
      ['Total Guru', (S.boot.guru || []).length, 'users', 'forest', 'guru'],
      ['Kehadiran Guru Hari Ini', pctH + '%', 'calendar-check-2', 'lime-solid', 'presensi'],
      ['Total Tunggakan', rp(tunggakan), 'mail-warning', 'rose', 'tagihan'],
      ['Kas Masuk Terverifikasi', rp(kasMasuk), 'banknote', 'mint', 'tagihan'],
      ['Bukti Menunggu Verif', pendingGrup + ' Bukti', 'shield-alert', 'amber', 'tagihan'],
      ['Tagihan Jatuh Tempo', overdue, 'clock-alert', 'amber', 'tagihan'],
      ['Notif WA Terkirim', d.antrianCount || 0, 'send', 'forest', 'notifikasi'],
      ['RDM Belum Validasi', rdmWait + ' Kelas', 'clipboard-list', 'rose', 'rdm'],
      ['Nilai RDM Terimpor', rdm.length, 'file-spreadsheet', 'blue', 'rdm']
    ];
    document.getElementById('kpiGrid12').innerHTML = kpis.map(k => `<div class="kpi-card" onclick="App.go('${k[4]}')"><div class="kpi-top"><div class="kpi-label">${esc(k[0])}</div><div class="kpi-icon ${k[3]}"><i data-lucide="${k[2]}"></i></div></div><div class="kpi-value">${esc(k[1])}</div></div>`).join('');
    document.getElementById('dashUpdated').textContent = 'Diperbarui: ' + (d.serverTime || '').replace('T', ' ').slice(0, 19);

    var dueRows = tg.filter(t => ['Belum Bayar','Terlambat','Menunggu Verifikasi'].includes(t.Status)).slice(0, 8);
    document.getElementById('dashTableWrap').innerHTML = dueRows.length ? `<table class="data-table"><thead><tr><th>Siswa</th><th>Kelas</th><th>Tagihan</th><th>Jatuh Tempo</th><th>Nominal</th><th>Status</th></tr></thead><tbody>` +
      dueRows.map(t => { var s = siswaObj(t.SubjekID); return `<tr><td><strong>${esc(s ? s.NamaSiswa : t.SubjekID)}</strong></td><td>${esc(kelasNm(t.KelasID))}</td><td>${esc(t.NamaTagihan)}</td><td class="tabular">${fmtDate(t.JatuhTempo)}</td><td class="tabular" style="font-weight:700;">${rp(t.Jumlah)}</td><td>${badge(t.Status)}</td></tr>`; }).join('') + `</tbody></table>`
      : '<div class="empty-state"><h3>Semua tagihan lunas!</h3></div>';

    if (w.Chart) {
      var dark = document.documentElement.getAttribute('data-theme') === 'dark';
      var gc = dark ? 'rgba(255,255,255,.08)' : '#E5ECE7', tc = dark ? '#BDD0C5' : '#5A6B61';
      var dm = {}; pre.forEach(p => { var dt = String(p.Tanggal).slice(5, 10); dm[dt] = dm[dt] || { H: 0, L: 0, A: 0 }; if (p.Status === 'Hadir') dm[dt].H++; else if (p.Status === 'Alpha') dm[dt].A++; else dm[dt].L++; });
      var dl = Object.keys(dm).sort().slice(-7);
      if (S.charts.p) S.charts.p.destroy();
      S.charts.p = new Chart(document.getElementById('chPresensi'), { type: 'bar', data: { labels: dl, datasets: [{ label: 'Hadir', data: dl.map(x => dm[x].H), backgroundColor: '#183223', borderRadius: 5 }, { label: 'Lain', data: dl.map(x => dm[x].L), backgroundColor: '#D97706', borderRadius: 5 }, { label: 'Alpha', data: dl.map(x => dm[x].A), backgroundColor: '#DC2626', borderRadius: 5 }] }, options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom', labels: { color: tc, boxWidth: 10 } } }, scales: { x: { grid: { display: false }, ticks: { color: tc } }, y: { beginAtZero: true, grid: { color: gc }, ticks: { color: tc } } } } });

      var kl = (S.boot.kelas || []).map(k => k.NamaKelas);
      var kPaid = (S.boot.kelas || []).map(k => tg.filter(t => t.KelasID === k.id && (t.Status === 'Lunas' || t.Status === 'Gratis')).reduce((s, t) => s + Number(t.Jumlah || 0), 0));
      var kDue = (S.boot.kelas || []).map(k => tg.filter(t => t.KelasID === k.id && !['Lunas','Gratis'].includes(t.Status)).reduce((s, t) => s + Number(t.Jumlah || 0), 0));
      if (S.charts.k) S.charts.k.destroy();
      S.charts.k = new Chart(document.getElementById('chKeuangan'), { type: 'bar', data: { labels: kl, datasets: [{ label: 'Lunas', data: kPaid, backgroundColor: '#16A34A', borderRadius: 5 }, { label: 'Tunggakan', data: kDue, backgroundColor: '#DC2626', borderRadius: 5 }] }, options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom', labels: { color: tc, boxWidth: 10 } } }, scales: { x: { grid: { display: false }, ticks: { color: tc } }, y: { beginAtZero: true, grid: { color: gc }, ticks: { color: tc } } } } });

      var vOk = rdm.filter(r => r.StatusValidasi === 'Divalidasi').length, pct = rdm.length ? Math.round((vOk / rdm.length) * 100) : 0;
      document.getElementById('rdmPct').textContent = pct + '%';
      if (S.charts.r) S.charts.r.destroy();
      S.charts.r = new Chart(document.getElementById('chRdm'), { type: 'doughnut', data: { labels: ['Valid', 'Menunggu'], datasets: [{ data: rdm.length ? [vOk, rdm.length - vOk] : [0, 1], backgroundColor: ['#87E034', dark ? '#2B3E33' : '#E5ECE7'], borderWidth: 0, cutout: '74%' }] }, options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom', labels: { color: tc, boxWidth: 10 } } } } });
    }
    icons();
  }

  /* ---------- PRESENSI ---------- */
  function renderPresensi() {
    var q = (document.getElementById('preSearch').value || '').toLowerCase();
    var st = document.getElementById('preStatus').value, mo = document.getElementById('preMonth').value;
    var rows = (S.cache.pre || []).filter(p => (!st || p.Status === st) && (!mo || String(p.Tanggal).startsWith(mo)) && (!q || guruNm(p.GuruID).toLowerCase().includes(q))).sort((a, b) => String(b.Tanggal).localeCompare(String(a.Tanggal)));
    document.getElementById('preKpi4').innerHTML = [
      ['Hadir', rows.filter(r => r.Status === 'Hadir').length, 'mint', 'check-circle-2'],
      ['Terlambat', rows.filter(r => r.Status === 'Terlambat').length, 'amber', 'clock'],
      ['Izin / Sakit', rows.filter(r => r.Status === 'Izin' || r.Status === 'Sakit').length, 'blue', 'file-text'],
      ['Alpha', rows.filter(r => r.Status === 'Alpha').length, 'rose', 'user-x']
    ].map(x => `<div class="kpi-card" style="cursor:default;"><div class="kpi-top"><span class="kpi-label">${x[0]}</span><span class="kpi-icon ${x[2]}"><i data-lucide="${x[3]}"></i></span></div><div class="kpi-value">${x[1]}</div></div>`).join('');
    document.getElementById('preTableWrap').innerHTML = rows.length ? `<table class="data-table"><thead><tr><th>Tanggal</th><th>Guru</th><th>Masuk</th><th>Pulang</th><th>Telat</th><th>Sumber</th><th>Status</th><th>Aksi</th></tr></thead><tbody>` +
      rows.slice(0, 60).map(r => `<tr><td class="tabular">${fmtDate(r.Tanggal)}</td><td><strong>${esc(guruNm(r.GuruID))}</strong></td><td class="tabular">${esc(r.JamMasuk || '-')}</td><td class="tabular">${esc(r.JamPulang || '-')}</td><td class="tabular">${r.MenitTerlambat ? r.MenitTerlambat + ' mnt' : '-'}</td><td>${esc(r.SumberData)}</td><td>${badge(r.Status)}</td><td><button class="btn btn-outline btn-icon btn-sm" onclick="App.openPresensiModal('${esc(r.id)}')"><i data-lucide="pencil"></i></button></td></tr>`).join('') + `</tbody></table>` : '<div class="empty-state"><h3>Belum ada data presensi</h3></div>';
    icons();
  }
  function openPresensiModal(id) {
    var ex = id ? S.cache.pre.find(x => x.id === id) : null;
    var gOpts = (S.boot.guru || []).map(g => `<option value="${esc(g.id)}" ${ex && ex.GuruID === g.id ? 'selected' : ''}>${esc(g.NamaGuru)}</option>`).join('');
    modal('genericModal', ex ? 'Edit Presensi' : 'Input Presensi Guru',
      `<form id="fPre" onsubmit="App.submitPresensi(event)"><input type="hidden" id="pId" value="${esc(ex ? ex.id : '')}">
      <div class="form-grid-2"><div class="form-group"><label class="form-label">Tanggal</label><input id="pTgl" type="date" class="form-control" value="${esc(ex ? fmtDate(ex.Tanggal) : today())}" required></div>
      <div class="form-group"><label class="form-label">Guru</label><select id="pGuru" class="form-select">${gOpts}</select></div></div>
      <div class="form-grid-3"><div class="form-group"><label class="form-label">Masuk</label><input id="pIn" type="time" class="form-control" value="${esc(ex ? ex.JamMasuk : '06:55')}"></div>
      <div class="form-group"><label class="form-label">Pulang</label><input id="pOut" type="time" class="form-control" value="${esc(ex ? ex.JamPulang : '14:30')}"></div>
      <div class="form-group"><label class="form-label">Status</label><select id="pSt" class="form-select">${['Hadir','Terlambat','Sakit','Izin','Alpha'].map(s => `<option ${ex && ex.Status === s ? 'selected' : ''}>${s}</option>`).join('')}</select></div></div>
      <div class="form-group"><label class="form-label">Keterangan</label><input id="pKet" class="form-control" value="${esc(ex ? ex.Keterangan : '')}"></div></form>`,
      `<button class="btn btn-outline" onclick="App.closeModal('genericModal')">Batal</button><button class="btn btn-lime" onclick="document.getElementById('fPre').requestSubmit()">Simpan</button>`);
  }
  function submitPresensi(e) {
    e.preventDefault();
    var p = { id: document.getElementById('pId').value, Tanggal: document.getElementById('pTgl').value, GuruID: document.getElementById('pGuru').value, JamMasuk: document.getElementById('pIn').value, JamPulang: document.getElementById('pOut').value, Status: document.getElementById('pSt').value, Keterangan: document.getElementById('pKet').value };
    closeModal('genericModal');
    // Turbo2 _sesudah: tulis + ambil list terbaru dalam 1 panggilan!
    T('presensi.save', p, { lengkap: true, sesudah: [['presensi.list', {}]] }).then(res => {
      if (res.sesudah && res.sesudah[0] && res.sesudah[0].ok) S.cache.pre = res.sesudah[0].data;
      renderPresensi(); toast('Presensi tersimpan!', 'success');
    }).catch(err => toast(err.message, 'error'));
  }
  function openImportPresensi() {
    modal('genericModal', 'Impor CSV Presensi Mesin',
      `<p style="font-size:13px;color:var(--text-secondary);">Header wajib: <code>Tanggal, IDMesinAbsen, JamMasuk, JamPulang, Keterangan</code></p>
      <div class="dropzone" onclick="document.getElementById('fImpPre').click()"><strong>Pilih file CSV / Excel</strong><input id="fImpPre" type="file" accept=".csv,.xlsx,.xls" class="hidden" onchange="App.parsePreFile(this)"></div><div id="impPreOut" style="margin-top:10px;"></div>`,
      `<button class="btn btn-outline" onclick="App.closeModal('genericModal')">Tutup</button><button class="btn btn-lime" id="btnImpPreOk" disabled onclick="App.execImpPre()">Impor Valid</button>`);
  }
  function parsePreFile(inp) {
    var f = inp.files[0]; if (!f) return;
    var r = new FileReader();
    r.onload = (e) => {
      var wb = w.XLSX.read(e.target.result, { type: 'array' });
      var rows = w.XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '' });
      S._impPre = rows.map(x => {
        var g = (S.boot.guru || []).find(u => String(u.IDMesinAbsen) === String(x.IDMesinAbsen || x.id_mesin_absen || '').trim());
        return g ? { Tanggal: String(x.Tanggal || x.tanggal).slice(0, 10), GuruID: g.id, JamMasuk: x.JamMasuk || x.jam_masuk, JamPulang: x.JamPulang || x.jam_pulang, Keterangan: x.Keterangan || '' } : null;
      }).filter(Boolean);
      document.getElementById('impPreOut').textContent = S._impPre.length + ' baris cocok dengan ID mesin guru.';
      document.getElementById('btnImpPreOk').disabled = !S._impPre.length;
    };
    r.readAsArrayBuffer(f);
  }
  function execImpPre() {
    closeModal('genericModal');
    T('presensi.import', { rows: S._impPre }, { lengkap: true, sesudah: [['presensi.list', {}]] }).then(res => {
      if (res.sesudah && res.sesudah[0] && res.sesudah[0].ok) S.cache.pre = res.sesudah[0].data;
      renderPresensi(); toast('Impor selesai: +' + res.data.inserted + ' baru, ' + res.data.updated + ' ubah.', 'success');
    }).catch(err => toast(err.message, 'error'));
  }

  /* ---------- TAGIHAN & PEMBAYARAN (gas-tagihan-pembayaran) ---------- */
  function switchTgTab(t) { S.tgTab = t; document.querySelectorAll('[data-tgtab]').forEach(b => b.classList.toggle('active', b.dataset.tgtab === t)); renderTagihan(); }
  function renderTagihan() {
    var b = S.cache.billing; if (!b) return;
    var tg = b.tagihan || [], pby = b.pembayaran || [], pot = b.potongan || [];
    var pendMap = {};
    pby.filter(x => x.Status === 'Menunggu').forEach(x => {
      if (!pendMap[x.GrupBayar]) pendMap[x.GrupBayar] = { grupBayar: x.GrupBayar, subjekId: x.SubjekID, tanggal: x.TanggalBayar, metode: x.Metode, buktiUrl: x.BuktiURL, total: 0, count: 0 };
      pendMap[x.GrupBayar].total += Number(x.Jumlah || 0); pendMap[x.GrupBayar].count++;
    });
    var pends = Object.values(pendMap);
    document.getElementById('tgPendCount').textContent = pends.length;
    var lunasSum = pby.filter(x => x.Status === 'Terverifikasi').reduce((s, x) => s + Number(x.Jumlah || 0), 0);
    var sisaSum = tg.filter(t => !['Lunas','Gratis'].includes(t.Status)).reduce((s, t) => s + Number(t.Jumlah || 0), 0);
    document.getElementById('tgKpi4').innerHTML = [
      ['Total Tagihan', tg.length + ' item', 'blue', 'layers'],
      ['Kas Terverifikasi', rp(lunasSum), 'mint', 'banknote'],
      ['Sisa Belum Lunas', rp(sisaSum), 'rose', 'alert-circle'],
      ['Antrean Bukti', pends.length + ' bukti', 'amber', 'shield-alert']
    ].map(x => `<div class="kpi-card" style="cursor:default;"><div class="kpi-top"><span class="kpi-label">${x[0]}</span><span class="kpi-icon ${x[2]}"><i data-lucide="${x[3]}"></i></span></div><div class="kpi-value">${x[1]}</div></div>`).join('');

    var wrap = document.getElementById('tgTableWrap');
    if (S.tgTab === 'pending') {
      wrap.innerHTML = pends.length ? `<table class="data-table"><thead><tr><th>Grup Bayar</th><th>Siswa</th><th>Jml Item</th><th>Total Transfer</th><th>Metode</th><th>Bukti</th><th>Verifikasi 1-Klik</th></tr></thead><tbody>` +
        pends.map(p => { var s = siswaObj(p.subjekId); return `<tr><td><code>${esc(p.grupBayar)}</code></td><td><strong>${esc(s ? s.NamaSiswa : p.subjekId)}</strong></td><td>${p.count} tagihan</td><td class="tabular" style="font-weight:800;">${rp(p.total)}</td><td>${esc(p.metode)}</td><td>${p.buktiUrl ? `<button class="btn btn-outline btn-sm" onclick="App.showBukti('${esc(p.buktiUrl)}')">Lihat Bukti</button>` : '-'}</td><td><div style="display:flex;gap:6px;"><button class="btn btn-lime btn-sm" onclick="App.verifyGrup('${esc(p.grupBayar)}','setuju')">Setujui</button><button class="btn btn-danger btn-sm" onclick="App.verifyGrup('${esc(p.grupBayar)}','tolak')">Tolak</button></div></td></tr>`; }).join('') + `</tbody></table>`
        : '<div class="empty-state"><h3>Antrean verifikasi kosong</h3></div>';
    } else if (S.tgTab === 'history') {
      var seen = {}, groups = [];
      pby.filter(x => x.Status === 'Terverifikasi').forEach(x => {
        if (!seen[x.GrupBayar]) { seen[x.GrupBayar] = { noKw: x.NoKwitansi, grup: x.GrupBayar, subjekId: x.SubjekID, tgl: x.TanggalBayar, metode: x.Metode, oleh: x.VerifiedBy, total: 0, count: 0 }; groups.push(seen[x.GrupBayar]); }
        seen[x.GrupBayar].total += Number(x.Jumlah || 0); seen[x.GrupBayar].count++;
      });
      wrap.innerHTML = groups.length ? `<table class="data-table"><thead><tr><th>No. Kwitansi</th><th>Tanggal</th><th>Siswa</th><th>Item</th><th>Total</th><th>Metode</th><th>Cetak</th></tr></thead><tbody>` +
        groups.reverse().map(g => { var s = siswaObj(g.subjekId); return `<tr><td><code><strong>${esc(g.noKw)}</strong></code></td><td class="tabular">${fmtDate(g.tgl)}</td><td>${esc(s ? s.NamaSiswa : g.subjekId)}</td><td>${g.count}</td><td class="tabular" style="font-weight:700;color:var(--ok-text);">${rp(g.total)}</td><td>${esc(g.metode)}</td><td><div style="display:flex;gap:5px;"><button class="btn btn-forest btn-sm" onclick="App.openReceiptPdf('${esc(g.grup)}')"><i data-lucide="file-text"></i> PDF QR</button><button class="btn btn-lime btn-sm" onclick="App.openReceiptThermal('${esc(g.grup)}')"><i data-lucide="printer"></i> Thermal</button></div></td></tr>`; }).join('') + `</tbody></table>`
        : '<div class="empty-state"><h3>Belum ada pembayaran terverifikasi</h3></div>';
    } else if (S.tgTab === 'discount') {
      wrap.innerHTML = `<div style="margin-bottom:10px;"><button class="btn btn-lime btn-sm" onclick="App.openDiscountModal()">+ Tambah Beasiswa / Potongan</button></div>` +
        (pot.length ? `<table class="data-table"><thead><tr><th>Siswa</th><th>Tipe</th><th>Nilai</th><th>Berlaku</th><th>Alasan</th><th>Aksi</th></tr></thead><tbody>` +
          pot.map(pt => { var s = siswaObj(pt.SubjekID); return `<tr><td><strong>${esc(s ? s.NamaSiswa : pt.SubjekID)}</strong></td><td>${esc(pt.Tipe)}</td><td class="tabular">${pt.Tipe === 'Persen' ? pt.Nilai + '%' : rp(pt.Nilai)}</td><td>${esc(pt.Berlaku)}</td><td>${esc(pt.Alasan)}</td><td><button class="btn btn-outline btn-sm" onclick="App.delDiscount('${esc(pt.id)}')">Hapus</button></td></tr>`; }).join('') + `</tbody></table>` : '<div class="empty-state"><h3>Belum ada aturan potongan</h3></div>');
    } else {
      wrap.innerHTML = tg.length ? `<table class="data-table"><thead><tr><th>Siswa</th><th>Tagihan</th><th>Asal</th><th>Potongan</th><th>Jumlah</th><th>Jatuh Tempo</th><th>Status</th><th>Aksi</th></tr></thead><tbody>` +
        tg.slice().reverse().slice(0, 80).map(t => {
          var s = siswaObj(t.SubjekID);
          return `<tr><td><strong>${esc(s ? s.NamaSiswa : t.SubjekID)}</strong><div style="font-size:11px;color:var(--text-muted);">${esc(kelasNm(t.KelasID))}</div></td><td>${esc(t.NamaTagihan)}</td><td class="tabular">${rp(t.JumlahAsal)}</td><td class="tabular">${rp(t.Potongan)}</td><td class="tabular" style="font-weight:800;">${rp(t.Jumlah)}</td><td class="tabular">${fmtDate(t.JatuhTempo)}</td><td>${badge(t.Status)}</td><td><div style="display:flex;gap:5px;">
            ${['Belum Bayar','Terlambat'].includes(t.Status) ? `<button class="btn btn-forest btn-sm" onclick="App.openBayarModal('${esc(t.id)}')">Bayar</button><button class="btn btn-outline btn-sm" onclick="App.cancelTagihan('${esc(t.id)}')">Batal</button>` : ''}
          </div></td></tr>`;
        }).join('') + `</tbody></table>` : '<div class="empty-state"><h3>Belum ada tagihan</h3></div>';
    }
    icons();
  }
  function showBukti(url) { document.getElementById('buktiLightboxImg').src = url; document.getElementById('buktiLightbox').classList.remove('hidden'); }
  function verifyGrup(grup, kep) {
    T('billing.verifyPayment', { GrupBayar: grup, Keputusan: kep }, { lengkap: true, sesudah: [['billing.list', {}]] }).then(res => {
      if (res.sesudah && res.sesudah[0] && res.sesudah[0].ok) S.cache.billing = res.sesudah[0].data;
      renderTagihan();
      toast(kep === 'setuju' ? 'Terverifikasi! Kwitansi: ' + res.data.noKwitansi : 'Pembayaran ditolak.', kep === 'setuju' ? 'success' : 'warning');
      if (kep === 'setuju') openReceiptThermal(grup);
    }).catch(err => toast(err.message, 'error'));
  }
  function openTerbitModal() {
    var kOpts = '<option value="ALL">Seluruh Siswa Aktif</option>' + (S.boot.kelas || []).map(k => `<option value="${esc(k.id)}">Kelas ${esc(k.NamaKelas)} (SPP ${rp(k.SPPBulanan)})</option>`).join('');
    modal('genericModal', 'Terbitkan Tagihan (Bulanan Multi-Bulan / Sekali Bayar)',
      `<form id="fTerbit" onsubmit="App.submitTerbit(event)">
        <div class="form-grid-2">
          <div class="form-group"><label class="form-label">Jenis Tagihan</label><select id="tbJenis" class="form-select" onchange="document.getElementById('tbSekaliBox').classList.toggle('hidden',this.value==='Bulanan')"><option value="Bulanan">SPP Bulanan (per kelas)</option><option value="Sekali">Sekali Bayar (Event/Ujian)</option></select></div>
          <div class="form-group"><label class="form-label">Target Kelas</label><select id="tbKelas" class="form-select">${kOpts}</select></div>
        </div>
        <div class="form-group"><label class="form-label">Pilih Bulan (bisa lebih dari 1 bulan, pisah koma)</label><input id="tbPeriodes" class="form-control" value="${ym()}" placeholder="2026-12, 2027-01, 2027-02"></div>
        <div id="tbSekaliBox" class="hidden">
          <div class="form-grid-3">
            <div class="form-group"><label class="form-label">Kode Tagihan</label><input id="tbKode" class="form-control" placeholder="PHBI-2026"></div>
            <div class="form-group"><label class="form-label">Nama Tagihan</label><input id="tbNama" class="form-control" placeholder="Kegiatan PHBI"></div>
            <div class="form-group"><label class="form-label">Nominal (Rp)</label><input id="tbNom" type="number" class="form-control" value="150000"></div>
          </div>
        </div>
        <div class="form-group"><label class="form-label">Tanggal Jatuh Tempo (hari ke-)</label><input id="tbJt" type="number" min="1" max="28" class="form-control" value="10"></div>
      </form>`,
      `<button class="btn btn-outline" onclick="App.closeModal('genericModal')">Batal</button><button class="btn btn-forest" onclick="document.getElementById('fTerbit').requestSubmit()">Terbitkan Sekarang</button>`);
  }
  function submitTerbit(e) {
    e.preventDefault();
    var p = {
      Jenis: document.getElementById('tbJenis').value,
      KelasID: document.getElementById('tbKelas').value,
      Periodes: document.getElementById('tbPeriodes').value.split(',').map(x => x.trim()).filter(Boolean),
      KodeTagihan: document.getElementById('tbKode').value.trim(),
      NamaTagihan: document.getElementById('tbNama').value.trim(),
      Nominal: Number(document.getElementById('tbNom').value || 0),
      JatuhTempoHari: document.getElementById('tbJt').value
    };
    closeModal('genericModal');
    T('billing.genBatch', p, { lengkap: true, sesudah: [['billing.list', {}]] }).then(res => {
      if (res.sesudah && res.sesudah[0] && res.sesudah[0].ok) S.cache.billing = res.sesudah[0].data;
      renderTagihan(); toast('Berhasil menerbitkan ' + res.data.created + ' tagihan baru.', 'success');
    }).catch(err => toast(err.message, 'error'));
  }
  function openBayarModal(preTagId) {
    var unpaid = ((S.cache.billing && S.cache.billing.tagihan) || []).filter(t => ['Belum Bayar','Terlambat'].includes(t.Status));
    if (!unpaid.length) return toast('Semua tagihan sudah lunas atau menunggu verifikasi.', 'info');
    modal('genericModal', 'Catat / Ajukan Pembayaran (1 Bukti Banyak Tagihan)',
      `<form id="fByr" onsubmit="App.submitBayar(event)">
        <div class="form-group"><label class="form-label">Centang Tagihan yang Dibayar (GrupBayar)</label>
          <div style="max-height:170px;overflow-y:auto;border:1px solid var(--border-hairline);border-radius:10px;padding:8px;">
            ${unpaid.map(t => { var s = siswaObj(t.SubjekID); return `<label style="display:flex;align-items:center;gap:8px;padding:5px 0;font-size:12.5px;"><input type="checkbox" class="byr-chk rbac-check" value="${esc(t.id)}" data-jml="${t.Jumlah}" ${t.id === preTagId ? 'checked' : ''} onchange="App.recalcBayar()"><span><strong>${esc(s ? s.NamaSiswa : t.SubjekID)}</strong> — ${esc(t.NamaTagihan)} (<strong>${rp(t.Jumlah)}</strong>)</span></label>`; }).join('')}
          </div>
        </div>
        <div class="form-grid-2">
          <div class="form-group"><label class="form-label">Total Nominal Transfer/Tunai</label><input id="byrTotal" type="number" class="form-control tabular" required></div>
          <div class="form-group"><label class="form-label">Metode</label><select id="byrMetode" class="form-select"><option>Transfer</option><option>Tunai</option></select></div>
        </div>
        <div class="form-grid-2">
          <div class="form-group"><label class="form-label">No. Referensi</label><input id="byrRef" class="form-control" placeholder="BSI-..."></div>
          <div class="form-group"><label class="form-label">Bukti Transfer (Opsional)</label><input id="byrFile" type="file" accept="image/*" class="form-control" style="padding:7px;"></div>
        </div>
        <label style="display:flex;align-items:center;gap:8px;font-size:13px;"><input type="checkbox" id="byrDirect" checked class="rbac-check"> Verifikasi langsung (lunas &amp; terbitkan kwitansi sekarang)</label>
      </form>`,
      `<button class="btn btn-outline" onclick="App.closeModal('genericModal')">Batal</button><button class="btn btn-lime" onclick="document.getElementById('fByr').requestSubmit()">Simpan Pembayaran</button>`);
    recalcBayar();
  }
  function recalcBayar() {
    var sum = 0;
    document.querySelectorAll('.byr-chk:checked').forEach(c => { sum += Number(c.dataset.jml || 0); });
    var el = document.getElementById('byrTotal'); if (el) el.value = sum || '';
  }
  function submitBayar(e) {
    e.preventDefault();
    var ids = Array.from(document.querySelectorAll('.byr-chk:checked')).map(c => c.value);
    if (!ids.length) return toast('Centang minimal 1 tagihan.', 'warning');
    var send = (b64, nm, mm) => {
      T('billing.submitProof', {
        TagihanIDs: ids, TotalJumlah: Number(document.getElementById('byrTotal').value),
        Metode: document.getElementById('byrMetode').value, NoReferensi: document.getElementById('byrRef').value,
        DirectVerify: document.getElementById('byrDirect').checked,
        buktiBase64: b64 || '', buktiName: nm || '', buktiMime: mm || ''
      }, { lengkap: true, sesudah: [['billing.list', {}]] }).then(res => {
        if (res.sesudah && res.sesudah[0] && res.sesudah[0].ok) S.cache.billing = res.sesudah[0].data;
        closeModal('genericModal'); renderTagihan();
        toast(res.data.noKwitansi ? 'Lunas! Kwitansi ' + res.data.noKwitansi : 'Bukti terkirim ke antrean verifikasi.', 'success');
        if (res.data.noKwitansi) openReceiptThermal(res.data.grupBayar);
      }).catch(err => toast(err.message, 'error'));
    };
    var fi = document.getElementById('byrFile');
    if (fi.files && fi.files[0]) { var f = fi.files[0], r = new FileReader(); r.onload = () => send(r.result, f.name, f.type); r.readAsDataURL(f); }
    else send();
  }
  function cancelTagihan(id) {
    T('billing.cancel', { id }, { lengkap: true, sesudah: [['billing.list', {}]] }).then(res => {
      if (res.sesudah && res.sesudah[0] && res.sesudah[0].ok) S.cache.billing = res.sesudah[0].data;
      renderTagihan(); toast('Tagihan dibatalkan dengan aman.', 'success');
    }).catch(err => toast(err.message, 'error'));
  }
  function openDiscountModal() {
    var sOpts = (S.cache.siswa || []).map(s => `<option value="${esc(s.id)}">${esc(s.NamaSiswa)} (${esc(s.NIS)})</option>`).join('');
    modal('genericModal', 'Tambah Potongan / Beasiswa',
      `<form id="fDisc" onsubmit="App.submitDiscount(event)">
        <div class="form-group"><label class="form-label">Siswa</label><select id="dcSw" class="form-select">${sOpts}</select></div>
        <div class="form-grid-3"><div class="form-group"><label class="form-label">Tipe</label><select id="dcTipe" class="form-select"><option>Nominal</option><option>Persen</option><option>Gratis</option></select></div>
        <div class="form-group"><label class="form-label">Nilai</label><input id="dcNilai" type="number" class="form-control" value="50000"></div>
        <div class="form-group"><label class="form-label">Berlaku</label><select id="dcBer" class="form-select"><option>Semua</option><option>Bulanan</option><option>Sekali</option></select></div></div>
        <div class="form-group"><label class="form-label">Alasan</label><input id="dcAlasan" class="form-control" placeholder="Beasiswa Prestasi / Yatim"></div>
      </form>`,
      `<button class="btn btn-outline" onclick="App.closeModal('genericModal')">Batal</button><button class="btn btn-lime" onclick="document.getElementById('fDisc').requestSubmit()">Simpan</button>`);
  }
  function submitDiscount(e) {
    e.preventDefault();
    T('discount.save', { SubjekID: document.getElementById('dcSw').value, Tipe: document.getElementById('dcTipe').value, Nilai: document.getElementById('dcNilai').value, Berlaku: document.getElementById('dcBer').value, Alasan: document.getElementById('dcAlasan').value }, { lengkap: true, sesudah: [['billing.list', {}]] }).then(res => {
      if (res.sesudah && res.sesudah[0] && res.sesudah[0].ok) S.cache.billing = res.sesudah[0].data;
      closeModal('genericModal'); renderTagihan(); toast('Aturan potongan disimpan.', 'success');
    }).catch(err => toast(err.message, 'error'));
  }
  function delDiscount(id) {
    T('discount.delete', { id }, { lengkap: true, sesudah: [['billing.list', {}]] }).then(res => {
      if (res.sesudah && res.sesudah[0] && res.sesudah[0].ok) S.cache.billing = res.sesudah[0].data;
      renderTagihan(); toast('Potongan dihapus.', 'success');
    });
  }
  function openReminderModal() {
    Q('reminder.preview', {}, { paksa: true }).then(res => {
      modal('genericModal', 'Pengingat Jatuh Tempo H-3 / H-0',
        `<p>Ditemukan <strong>${res.count}</strong> tagihan yang perlu dikirim pengingat via antrean WhatsApp/Email.</p>` +
        (res.items.length ? `<div class="table-responsive" style="max-height:240px;"><table class="data-table"><thead><tr><th>Jenis</th><th>Siswa</th><th>Tagihan</th><th>Jatuh Tempo</th><th>Jumlah</th></tr></thead><tbody>${res.items.map(i => `<tr><td>${badge(i.jenis)}</td><td>${esc(i.nama)}</td><td>${esc(i.namaTagihan)}</td><td>${fmtDate(i.jatuhTempo)}</td><td>${rp(i.jumlah)}</td></tr>`).join('')}</tbody></table></div>` : ''),
        `<button class="btn btn-outline" onclick="App.closeModal('genericModal')">Tutup</button>${res.count ? `<button class="btn btn-lime" onclick="App.runReminder()">Antrekan ${res.count} Pengingat</button>` : ''}`);
    });
  }
  function runReminder() {
    closeModal('genericModal');
    T('reminder.run', {}).then(res => toast(`Berhasil mengantrekan ${res.queued} notifikasi pengingat!`, 'success')).catch(err => toast(err.message, 'error'));
  }

  /* ---------- KWITANSI PDF (jsPDF + QR HMAC) & STRUK THERMAL 58/80mm ---------- */
  function openReceiptPdf(grup) {
    Q('billing.receipt', { GrupBayar: grup }).then(rc => {
      var { jsPDF } = w.jspdf, br = S.boot.branding || {};
      var doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a5' });
      doc.setFont('helvetica', 'bold'); doc.setFontSize(13); doc.setTextColor(24, 50, 35);
      doc.text((br.NAMA_MADRASAH || 'MADRASAH').toUpperCase(), 105, 14, { align: 'center' });
      doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.text(br.ALAMAT || '', 105, 19, { align: 'center' });
      doc.line(14, 22, 196, 22);
      doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.text('KWITANSI PEMBAYARAN RESMI — ' + rc.noKwitansi, 105, 29, { align: 'center' });
      doc.autoTable({ startY: 34, head: [['Uraian Tagihan', 'Periode', 'Jumlah']], body: rc.rincian.map(r => [r.nama, r.periode, rp(r.jumlah)]), foot: [['TOTAL (' + rc.metode + ')', '', rp(rc.total)]], headStyles: { fillColor: [24, 50, 35] }, footStyles: { fillColor: [233, 248, 218], textColor: [20, 43, 29], fontStyle: 'bold' }, styles: { fontSize: 9 } });
      var y = doc.lastAutoTable.finalY + 8;
      doc.setFont('helvetica', 'normal'); doc.setFontSize(9);
      doc.text(`Siswa: ${rc.siswaNama} (NIS ${rc.nis}) • Kelas ${rc.kelas}`, 14, y);
      doc.text(`Tanggal: ${fmtDate(rc.tanggal)} • Petugas: ${rc.verifiedBy}`, 14, y + 6);
      var qs = document.getElementById('qrStage'); qs.innerHTML = '';
      if (w.QRCode) {
        new w.QRCode(qs, { text: rc.verifyUrl, width: 96, height: 96 });
        var cv = qs.querySelector('canvas');
        if (cv) { doc.addImage(cv.toDataURL('image/png'), 'PNG', 168, y - 4, 24, 24); doc.setFontSize(7); doc.text('Scan Verifikasi', 180, y + 23, { align: 'center' }); }
      }
      var uri = doc.output('datauristring');
      modal('previewModal', 'Kwitansi PDF — ' + rc.noKwitansi, `<iframe src="${uri}" style="width:100%;height:60vh;border:none;border-radius:12px;"></iframe>`,
        `<button class="btn btn-outline" onclick="App.closeModal('previewModal')">Tutup</button><button class="btn btn-forest" onclick="document.getElementById('previewModalBody').querySelector('iframe').contentWindow.print()">Print</button><a class="btn btn-lime" download="${rc.noKwitansi}.pdf" href="${uri}">Unduh PDF</a>`);
    });
  }
  function openReceiptThermal(grup) {
    Q('billing.receipt', { GrupBayar: grup }).then(rc => {
      var br = S.boot.branding || {}, st = w.StrukPrinter.pengaturan();
      var kode = st.lebar >= 80 ? 'STRUK_80' : 'STRUK_58';
      var tpl = (w.StrukPrinter.templates || []).find(t => t.kode === kode) || { isi: '[C][B]{{TOKO_NAMA}}\n[LR]No||{{NOTA}}\n[LR]TOTAL||{{TOTAL|rp}}\n[QR]{{URL_VERIFIKASI}}', lebar: st.lebar >= 80 ? 48 : 32 };
      var data = {
        TOKO_NAMA: br.NAMA_MADRASAH || 'SIM Madrasah', TOKO_ALAMAT: br.ALAMAT || '', TOKO_WA: br.TELP || '',
        NOTA: rc.noKwitansi, TANGGAL: fmtDate(rc.tanggal), JAM: '', KASIR: rc.verifiedBy,
        PELANGGAN: rc.siswaNama + ' (' + rc.kelas + ')',
        ITEM: rc.rincian.map(r => ({ NAMA: r.nama, SUB: r.jumlah })),
        TOTAL: rc.total, METODE: rc.metode, STATUS: 'LUNAS', URL_VERIFIKASI: rc.verifyUrl, HASH: rc.qrToken
      };
      var hasil = w.StrukEngine.render(tpl.isi, data, tpl.lebar, { qr: st.qr, logo: st.logo, logoUrl: br.LOGO_URL });
      var waLink = w.StrukPrinter.waMonospace(hasil, rc.wa);
      modal('previewModal', 'Pratinjau Struk Thermal (' + st.lebar + 'mm)',
        `<div class="paper-wrap" id="modalThermalPaper">${w.StrukEngine.html(hasil)}</div>`,
        `<button class="btn btn-outline" onclick="App.closeModal('previewModal')">Tutup</button>
         <a class="btn btn-success-outline" href="${esc(waLink)}" target="_blank" rel="noopener">Kirim WA</a>
         <button class="btn btn-lime" id="btnDoThermal"><i data-lucide="printer"></i><span>Cetak (${esc(st.metode)})</span></button>`);
      w.StrukPrinter.renderQrInside(document.getElementById('modalThermalPaper'));
      document.getElementById('btnDoThermal').onclick = () => {
        w.StrukPrinter.cetak(hasil, st).then(r => toast('Dicetak via ' + r.cara + (r.sebab ? ' (' + r.sebab + ')' : ''), 'success'));
      };
    });
  }

  /* ---------- STRUK EDITOR & PRINTER PAGE ---------- */
  function switchStTab(t) { S.stTab = t; document.querySelectorAll('[data-sttab]').forEach(b => b.classList.toggle('active', b.dataset.sttab === t)); document.getElementById('stPanelEditor').classList.toggle('hidden', t !== 'editor'); document.getElementById('stPanelPrinter').classList.toggle('hidden', t !== 'printer'); }
  function renderStrukPage() {
    var tpls = w.StrukPrinter.templates || [];
    var sel = document.getElementById('stModelSelect');
    sel.innerHTML = tpls.map(t => `<option value="${esc(t.kode)}">${esc(t.nama)} (v${t.versi || 1})</option>`).join('');
    loadSelectedModel();
    var p = w.StrukPrinter.pengaturan();
    document.getElementById('prLebar').value = String(p.lebar || 58);
    document.getElementById('prMetode').value = p.metode || 'browser';
    document.getElementById('prQr').checked = p.qr !== false;
    document.getElementById('prCut').checked = p.autoCut !== false;
    document.getElementById('prLogo').checked = !!p.logo;
    document.getElementById('prBeep').checked = !!p.beep;
  }
  function loadSelectedModel() {
    var kode = document.getElementById('stModelSelect').value;
    var t = (w.StrukPrinter.templates || []).find(x => x.kode === kode);
    if (!t) return;
    document.getElementById('stModelWidth').value = String(t.lebar || 32);
    document.getElementById('stModelBody').value = t.isi || '';
    renderStPreview();
  }
  function renderStPreview() {
    var br = S.boot.branding || {};
    var cols = Number(document.getElementById('stModelWidth').value) || 32;
    var isi = document.getElementById('stModelBody').value;
    var sample = {
      TOKO_NAMA: br.NAMA_MADRASAH || 'MTs Al-Hikmah', TOKO_ALAMAT: br.ALAMAT || 'Jl. Pesantren No. 18', TOKO_WA: br.TELP || '081234567890',
      NOTA: 'KW-2026-000001', RESI: 'DOC-2026-0042', TANGGAL: today(), JAM: '09:15', KASIR: S.boot.me.nama, PETUGAS: S.boot.me.nama,
      PELANGGAN: 'Aisyah Putri (VII-A)', PENGIRIM: 'TU Madrasah', PENERIMA: 'Wali Kelas VII-A', LAYANAN: 'Dokumen Resmi',
      ITEM: [{ NAMA: 'SPP Des 2026', SUB: 250000 }, { NAMA: 'Kegiatan PHBI', SUB: 150000 }],
      TOTAL: 400000, METODE: 'Transfer BSI', STATUS: 'LUNAS', URL_VERIFIKASI: 'https://contoh.id/#kwitansi=DEMO', URL_LACAK: 'https://contoh.id/#doc=42', HASH: 'sha256:9af81c2b3d4e'
    };
    var h = w.StrukEngine.render(isi, sample, cols, { qr: true, logo: false });
    var box = document.getElementById('stLivePaper');
    box.innerHTML = w.StrukEngine.html(h);
    w.StrukPrinter.renderQrInside(box);
  }
  function saveModel() {
    var kode = document.getElementById('stModelSelect').value;
    T('struk.simpan', { kode, lebar: Number(document.getElementById('stModelWidth').value), isi: document.getElementById('stModelBody').value }).then(res => {
      w.StrukPrinter.pasang({ templates: res.templates, server: res.printer });
      toast('Model struk tersimpan!', 'success');
    }).catch(err => toast(err.message, 'error'));
  }
  function resetModel() {
    var kode = document.getElementById('stModelSelect').value;
    T('struk.reset', { kode }).then(res => {
      w.StrukPrinter.pasang({ templates: res.templates, server: res.printer });
      loadSelectedModel(); toast('Model direset ke bawaan.', 'success');
    }).catch(err => toast(err.message, 'error'));
  }
  function savePrinterSettings(e) {
    e.preventDefault();
    var obj = { lebar: Number(document.getElementById('prLebar').value), metode: document.getElementById('prMetode').value, qr: document.getElementById('prQr').checked, autoCut: document.getElementById('prCut').checked, logo: document.getElementById('prLogo').checked, beep: document.getElementById('prBeep').checked };
    w.StrukPrinter.simpanLokal(obj);
    T('printer.simpan', obj).then(() => toast('Pengaturan printer disimpan!', 'success')).catch(err => toast(err.message, 'warning'));
  }
  function testThermalPrint() {
    var st = w.StrukPrinter.pengaturan();
    var h = w.StrukEngine.render('[C][B]TES PRINTER THERMAL\n[=]\n[C]SIM Madrasah Terpadu\n[C]Lebar: ' + st.lebar + ' mm\n[LR]Status||SIAP CETAK\n[FEED][CUT]', {}, st.lebar >= 80 ? 48 : 32, {});
    w.StrukPrinter.cetak(h, st).then(r => toast('Tes cetak via ' + r.cara, 'success'));
  }

  /* ---------- BUKU INDUK, KELAS/MUTASI, RDM, GURU ---------- */
  function renderSiswa() {
    var q = (document.getElementById('swSearch').value || '').toLowerCase();
    var kls = document.getElementById('swKelas').value;
    var rows = (S.cache.siswa || []).filter(s => (!kls || s.KelasID === kls) && (!q || (s.NamaSiswa + ' ' + s.NIS + ' ' + s.NISN).toLowerCase().includes(q)));
    document.getElementById('swTableWrap').innerHTML = rows.length ? `<table class="data-table"><thead><tr><th>Siswa</th><th>NIS / NISN</th><th>Kelas</th><th>Ortu &amp; WA</th><th>Status WA</th><th>Status</th><th>Aksi</th></tr></thead><tbody>` +
      rows.map(s => `<tr><td><div class="cell-person"><span class="avatar-sm">${esc(initials(s.NamaSiswa))}</span><strong>${esc(s.NamaSiswa)}</strong></div></td><td class="tabular">${esc(s.NIS)} / ${esc(s.NISN || '-')}</td><td>${esc(kelasNm(s.KelasID))}</td><td>${esc(s.NamaAyah || '-')}<div style="font-size:11px;color:var(--text-muted);">${esc(s.NoHPOrtu || '-')}</div></td><td>${badge(s.StatusWA || 'Belum Cek')}</td><td>${badge(s.Status)}</td><td><button class="btn btn-outline btn-sm" onclick="App.openSiswaModal('${esc(s.id)}')">Edit</button></td></tr>`).join('') + `</tbody></table>` : '<div class="empty-state"><h3>Tidak ada siswa</h3></div>';
  }
  function openSiswaModal(id) {
    var ex = id ? siswaObj(id) : null;
    var kOpts = (S.boot.kelas || []).map(k => `<option value="${esc(k.id)}" ${ex && ex.KelasID === k.id ? 'selected' : ''}>${esc(k.NamaKelas)}</option>`).join('');
    modal('genericModal', ex ? 'Edit Siswa' : 'Tambah Siswa',
      `<form id="fSw" onsubmit="App.submitSiswa(event)"><input type="hidden" id="swId" value="${esc(ex ? ex.id : '')}">
      <div class="form-grid-3"><div class="form-group"><label class="form-label">NIS *</label><input id="swNis" class="form-control" value="${esc(ex ? ex.NIS : '')}" required></div>
      <div class="form-group"><label class="form-label">NISN</label><input id="swNisn" class="form-control" value="${esc(ex ? ex.NISN : '')}"></div>
      <div class="form-group"><label class="form-label">JK</label><select id="swJk" class="form-select"><option value="L" ${ex && ex.JK === 'L' ? 'selected' : ''}>L</option><option value="P" ${ex && ex.JK === 'P' ? 'selected' : ''}>P</option></select></div></div>
      <div class="form-grid-2"><div class="form-group"><label class="form-label">Nama Siswa *</label><input id="swNama" class="form-control" value="${esc(ex ? ex.NamaSiswa : '')}" required></div>
      <div class="form-group"><label class="form-label">Kelas</label><select id="swKls" class="form-select">${kOpts}</select></div></div>
      <div class="form-grid-3"><div class="form-group"><label class="form-label">Nama Ayah</label><input id="swAyah" class="form-control" value="${esc(ex ? ex.NamaAyah : '')}"></div>
      <div class="form-group"><label class="form-label">Email Ortu</label><input id="swEmail" type="email" class="form-control" value="${esc(ex ? ex.EmailOrtu : '')}"></div>
      <div class="form-group"><label class="form-label">No. WA Ortu</label><input id="swHp" class="form-control" value="${esc(ex ? ex.NoHPOrtu : '')}"></div></div>
      <div class="form-group"><label class="form-label">Alamat</label><input id="swAlmt" class="form-control" value="${esc(ex ? ex.Alamat : '')}"></div></form>`,
      `<button class="btn btn-outline" onclick="App.closeModal('genericModal')">Batal</button><button class="btn btn-lime" onclick="document.getElementById('fSw').requestSubmit()">Simpan</button>`, 'modal-lg');
  }
  function submitSiswa(e) {
    e.preventDefault();
    var p = { id: document.getElementById('swId').value, NIS: document.getElementById('swNis').value, NISN: document.getElementById('swNisn').value, JK: document.getElementById('swJk').value, NamaSiswa: document.getElementById('swNama').value, KelasID: document.getElementById('swKls').value, NamaAyah: document.getElementById('swAyah').value, EmailOrtu: document.getElementById('swEmail').value, NoHPOrtu: document.getElementById('swHp').value, Alamat: document.getElementById('swAlmt').value };
    closeModal('genericModal');
    T('siswa.save', p, { lengkap: true, sesudah: [['siswa.list', {}]] }).then(res => {
      if (res.sesudah && res.sesudah[0] && res.sesudah[0].ok) S.cache.siswa = res.sesudah[0].data;
      renderSiswa(); toast('Data siswa tersimpan!', 'success');
    }).catch(err => toast(err.message, 'error'));
  }

  function renderRdm() {
    var kls = document.getElementById('rdmKelas').value, sem = document.getElementById('rdmSem').value;
    document.getElementById('rdmStrip').innerHTML = (S.boot.kelas || []).map(k => {
      var list = (S.cache.rdm || []).filter(r => r.KelasID === k.id && r.Semester === sem);
      var ok = list.filter(r => r.StatusValidasi === 'Divalidasi').length, pct = list.length ? Math.round((ok / list.length) * 100) : 0;
      return `<div class="progress-card" onclick="document.getElementById('rdmKelas').value='${esc(k.id)}';App.renderRdm()"><strong>${esc(k.NamaKelas)}</strong><div class="progress-bar-bg"><div class="progress-bar-fill" style="width:${pct}%"></div></div><small>${ok}/${list.length} valid (${pct}%)</small></div>`;
    }).join('');
    var rows = (S.cache.rdm || []).filter(r => (!kls || r.KelasID === kls) && r.Semester === sem);
    document.getElementById('rdmTableWrap').innerHTML = rows.length ? `<table class="data-table"><thead><tr><th>Siswa</th><th>Kelas</th><th>Mapel</th><th>NP</th><th>NK</th><th>Akhir</th><th>Pred</th><th>Status</th></tr></thead><tbody>` +
      rows.map(r => { var s = siswaObj(r.SiswaID); return `<tr><td><strong>${esc(s ? s.NamaSiswa : r.SiswaID)}</strong></td><td>${esc(kelasNm(r.KelasID))}</td><td>${esc(r.NamaMapel)}</td><td class="tabular">${r.NilaiPengetahuan}</td><td class="tabular">${r.NilaiKeterampilan}</td><td class="tabular" style="font-weight:800;">${r.NilaiAkhir}</td><td>${badge(r.Predikat)}</td><td>${badge(r.StatusValidasi)}</td></tr>`; }).join('') + `</tbody></table>` : '<div class="empty-state"><h3>Belum ada nilai RDM</h3></div>';
  }
  function validateRdmKelas() {
    var kls = document.getElementById('rdmKelas').value, sem = document.getElementById('rdmSem').value;
    if (!kls) return toast('Pilih 1 kelas terlebih dahulu.', 'warning');
    T('rdm.validate', { KelasID: kls, Semester: sem }, { lengkap: true, sesudah: [['rdm.list', {}]] }).then(res => {
      if (res.sesudah && res.sesudah[0] && res.sesudah[0].ok) S.cache.rdm = res.sesudah[0].data;
      renderRdm(); toast('Validasi selesai (' + res.data.count + ' nilai dikunci).', 'success');
    }).catch(err => toast(err.message, 'error'));
  }
  function downloadRdmTemplate() {
    xlsxDownload((S.cache.siswa || []).filter(s => s.Status === 'Aktif').map(s => ({ NIS: s.NIS, NamaSiswa: s.NamaSiswa, KodeMapel: 'MTK', NamaMapel: 'Matematika', KKM: 75, NilaiPengetahuan: 85, NilaiKeterampilan: 88 })), 'Template_RDM.xlsx', 'Nilai');
  }
  function openImportRdm() {
    modal('genericModal', 'Impor Nilai RDM (Chunk 200 Baris)',
      `<div class="dropzone" onclick="document.getElementById('fImpRdm').click()"><strong>Pilih file CSV / Excel RDM</strong><input id="fImpRdm" type="file" accept=".csv,.xlsx,.xls" class="hidden" onchange="App.parseRdmFile(this)"></div><div id="impRdmOut" style="margin-top:10px;"></div>`,
      `<button class="btn btn-outline" onclick="App.closeModal('genericModal')">Tutup</button><button class="btn btn-lime" id="btnImpRdmOk" disabled onclick="App.execImpRdm()">Impor Sekarang</button>`);
  }
  function parseRdmFile(inp) {
    var f = inp.files[0]; if (!f) return;
    var r = new FileReader();
    r.onload = (e) => {
      var wb = w.XLSX.read(e.target.result, { type: 'array' });
      var rows = w.XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '' });
      S._impRdm = rows.map(x => {
        var sw = (S.cache.siswa || []).find(s => String(s.NIS) === String(x.NIS || x.nis || '').trim());
        return sw ? { SiswaID: sw.id, KelasID: sw.KelasID, KodeMapel: x.KodeMapel || x.kode_mapel, NamaMapel: x.NamaMapel || x.nama_mapel, KKM: x.KKM || 75, NilaiPengetahuan: x.NilaiPengetahuan || 0, NilaiKeterampilan: x.NilaiKeterampilan || 0 } : null;
      }).filter(Boolean);
      document.getElementById('impRdmOut').textContent = S._impRdm.length + ' baris nilai valid siap dikirim.';
      document.getElementById('btnImpRdmOk').disabled = !S._impRdm.length;
    };
    r.readAsArrayBuffer(f);
  }
  function execImpRdm() {
    closeModal('genericModal');
    T('rdm.import', { rows: S._impRdm }, { lengkap: true, sesudah: [['rdm.list', {}]] }).then(res => {
      if (res.sesudah && res.sesudah[0] && res.sesudah[0].ok) S.cache.rdm = res.sesudah[0].data;
      renderRdm(); toast('Impor RDM selesai!', 'success');
    }).catch(err => toast(err.message, 'error'));
  }

  function renderKelasMutasi() {
    document.getElementById('kmKelasWrap').innerHTML = `<table class="data-table"><thead><tr><th>Kelas</th><th>Tingkat</th><th>Wali Kelas</th><th>SPP/Bulan</th><th>Aksi</th></tr></thead><tbody>` +
      (S.boot.kelas || []).map(k => `<tr><td><strong>${esc(k.NamaKelas)}</strong></td><td>${esc(k.Tingkat)}</td><td>${esc(guruNm(k.WaliKelasID))}</td><td class="tabular">${rp(k.SPPBulanan)}</td><td><button class="btn btn-outline btn-sm" onclick="App.openKelasModal('${esc(k.id)}')">Edit</button></td></tr>`).join('') + `</tbody></table>`;
    document.getElementById('kmMutasiWrap').innerHTML = S.cache.mutasi.length ? `<table class="data-table"><thead><tr><th>Tgl</th><th>Siswa</th><th>Jenis</th><th>Asal/Tujuan</th><th>No. Surat</th></tr></thead><tbody>` +
      S.cache.mutasi.map(m => `<tr><td class="tabular">${fmtDate(m.Tanggal)}</td><td>${esc((siswaObj(m.SiswaID) || {}).NamaSiswa || m.SiswaID)}</td><td>${badge(m.JenisMutasi)}</td><td>${esc(m.AsalTujuan)}</td><td><code>${esc(m.NoSurat || '-')}</code></td></tr>`).join('') + `</tbody></table>` : '<div class="empty-state"><h3>Belum ada mutasi</h3></div>';
  }
  function openKelasModal(id) {
    var ex = id ? S.boot.kelas.find(k => k.id === id) : null;
    var gOpts = (S.boot.guru || []).map(g => `<option value="${esc(g.id)}" ${ex && ex.WaliKelasID === g.id ? 'selected' : ''}>${esc(g.NamaGuru)}</option>`).join('');
    modal('genericModal', ex ? 'Edit Kelas' : 'Tambah Kelas',
      `<form id="fKls" onsubmit="App.submitKelas(event)"><input type="hidden" id="kId" value="${esc(ex ? ex.id : '')}">
      <div class="form-grid-2"><div class="form-group"><label class="form-label">Nama Kelas</label><input id="kNm" class="form-control" value="${esc(ex ? ex.NamaKelas : '')}" required></div>
      <div class="form-group"><label class="form-label">Tingkat</label><input id="kTkt" class="form-control" value="${esc(ex ? ex.Tingkat : 'VII')}"></div></div>
      <div class="form-grid-2"><div class="form-group"><label class="form-label">Wali Kelas</label><select id="kWali" class="form-select">${gOpts}</select></div>
      <div class="form-group"><label class="form-label">SPP Bulanan (Rp)</label><input id="kSpp" type="number" class="form-control" value="${esc(ex ? ex.SPPBulanan : 250000)}"></div></div></form>`,
      `<button class="btn btn-outline" onclick="App.closeModal('genericModal')">Batal</button><button class="btn btn-lime" onclick="document.getElementById('fKls').requestSubmit()">Simpan</button>`);
  }
  function submitKelas(e) {
    e.preventDefault();
    T('kelas.save', { id: document.getElementById('kId').value, NamaKelas: document.getElementById('kNm').value, Tingkat: document.getElementById('kTkt').value, WaliKelasID: document.getElementById('kWali').value, SPPBulanan: Number(document.getElementById('kSpp').value) }, { lengkap: true, sesudah: [['kelas.list', {}]] }).then(res => {
      if (res.sesudah && res.sesudah[0] && res.sesudah[0].ok) S.boot.kelas = res.sesudah[0].data;
      closeModal('genericModal'); renderKelasMutasi(); toast('Kelas disimpan!', 'success');
    }).catch(err => toast(err.message, 'error'));
  }
  function openMutasiModal() {
    var sOpts = (S.cache.siswa || []).map(s => `<option value="${esc(s.id)}">${esc(s.NamaSiswa)} (${esc(s.NIS)})</option>`).join('');
    modal('genericModal', 'Catat Mutasi Siswa',
      `<form id="fMut" onsubmit="App.submitMutasi(event)"><div class="form-group"><label class="form-label">Siswa</label><select id="mSw" class="form-select">${sOpts}</select></div>
      <div class="form-grid-2"><div class="form-group"><label class="form-label">Jenis</label><select id="mJns" class="form-select"><option>Mutasi Keluar</option><option>Mutasi Masuk</option><option>Lulus</option></select></div>
      <div class="form-group"><label class="form-label">Tanggal</label><input id="mTgl" type="date" class="form-control" value="${today()}"></div></div>
      <div class="form-group"><label class="form-label">Asal / Tujuan</label><input id="mSek" class="form-control" required></div>
      <div class="form-group"><label class="form-label">No. Surat</label><input id="mSrt" class="form-control"></div></form>`,
      `<button class="btn btn-outline" onclick="App.closeModal('genericModal')">Batal</button><button class="btn btn-forest" onclick="document.getElementById('fMut').requestSubmit()">Simpan Mutasi</button>`);
  }
  function submitMutasi(e) {
    e.preventDefault();
    T('mutasi.save', { SiswaID: document.getElementById('mSw').value, JenisMutasi: document.getElementById('mJns').value, Tanggal: document.getElementById('mTgl').value, AsalTujuan: document.getElementById('mSek').value, NoSurat: document.getElementById('mSrt').value }, { lengkap: true, sesudah: [['mutasi.list', {}], ['siswa.list', {}]] }).then(res => {
      if (res.sesudah && res.sesudah[0] && res.sesudah[0].ok) S.cache.mutasi = res.sesudah[0].data;
      if (res.sesudah && res.sesudah[1] && res.sesudah[1].ok) S.cache.siswa = res.sesudah[1].data;
      closeModal('genericModal'); renderKelasMutasi(); toast('Mutasi dicatat!', 'success');
    });
  }

  function renderGuru() {
    document.getElementById('guruTableWrap').innerHTML = `<table class="data-table"><thead><tr><th>Guru</th><th>NIP</th><th>Jabatan</th><th>ID Mesin</th><th>No. WA</th><th>Status WA</th><th>Aksi</th></tr></thead><tbody>` +
      (S.boot.guru || []).map(g => `<tr><td><strong>${esc(g.NamaGuru)}</strong></td><td class="tabular">${esc(g.NIP || '-')}</td><td>${esc(g.Jabatan)}</td><td><code>${esc(g.IDMesinAbsen || '-')}</code></td><td class="tabular">${esc(g.NoHP || '-')}</td><td>${badge(g.StatusWA || 'Belum Cek')}</td><td><button class="btn btn-outline btn-sm" onclick="App.openGuruModal('${esc(g.id)}')">Edit</button></td></tr>`).join('') + `</tbody></table>`;
  }
  function openGuruModal(id) {
    var ex = id ? S.boot.guru.find(g => g.id === id) : null;
    modal('genericModal', ex ? 'Edit Guru' : 'Tambah Guru',
      `<form id="fGru" onsubmit="App.submitGuru(event)"><input type="hidden" id="gId" value="${esc(ex ? ex.id : '')}">
      <div class="form-grid-2"><div class="form-group"><label class="form-label">Nama Guru *</label><input id="gNm" class="form-control" value="${esc(ex ? ex.NamaGuru : '')}" required></div>
      <div class="form-group"><label class="form-label">NIP</label><input id="gNip" class="form-control" value="${esc(ex ? ex.NIP : '')}"></div></div>
      <div class="form-grid-3"><div class="form-group"><label class="form-label">Jabatan</label><input id="gJab" class="form-control" value="${esc(ex ? ex.Jabatan : '')}"></div>
      <div class="form-group"><label class="form-label">ID Mesin</label><input id="gMsn" class="form-control" value="${esc(ex ? ex.IDMesinAbsen : '')}"></div>
      <div class="form-group"><label class="form-label">No. WA</label><input id="gHp" class="form-control" value="${esc(ex ? ex.NoHP : '')}"></div></div></form>`,
      `<button class="btn btn-outline" onclick="App.closeModal('genericModal')">Batal</button><button class="btn btn-lime" onclick="document.getElementById('fGru').requestSubmit()">Simpan</button>`);
  }
  function submitGuru(e) {
    e.preventDefault();
    T('guru.save', { id: document.getElementById('gId').value, NamaGuru: document.getElementById('gNm').value, NIP: document.getElementById('gNip').value, Jabatan: document.getElementById('gJab').value, IDMesinAbsen: document.getElementById('gMsn').value, NoHP: document.getElementById('gHp').value }, { lengkap: true, sesudah: [['guru.list', {}]] }).then(res => {
      if (res.sesudah && res.sesudah[0] && res.sesudah[0].ok) S.boot.guru = res.sesudah[0].data;
      closeModal('genericModal'); renderGuru(); toast('Guru tersimpan!', 'success');
    });
  }

  /* ---------- WA & NOTIFIKASI + CRM KONTAK ---------- */
  function switchNfTab(t) {
    S.nfTab = t;
    document.querySelectorAll('[data-nftab]').forEach(b => b.classList.toggle('active', b.dataset.nftab === t));
    document.getElementById('nfPanelBlast').classList.toggle('hidden', t !== 'blast');
    document.getElementById('nfPanelQueue').classList.toggle('hidden', t !== 'queue');
    document.getElementById('nfPanelConfig').classList.toggle('hidden', t !== 'config');
    renderNotifikasi();
  }
  function renderNotifikasi() {
    renderBlastAudience();
    document.getElementById('blastHistoryWrap').innerHTML = (S.cache.blasts || []).length ? `<table class="data-table"><thead><tr><th>Judul</th><th>Total</th><th>Terkirim</th><th>Gagal</th><th>Batch / Jeda</th><th>Status</th><th>Aksi</th></tr></thead><tbody>` +
      S.cache.blasts.map(b => `<tr><td><strong>${esc(b.Judul)}</strong></td><td>${b.Total}</td><td style="color:var(--ok-text);font-weight:700;">${b.Terkirim}</td><td style="color:var(--err-text);">${b.Gagal}</td><td>${b.UkuranBatch} / ${esc(b.JedaDetik)}s</td><td>${badge(b.Status)}</td><td>${b.Status === 'Berjalan' ? `<div style="display:flex;gap:5px;"><button class="btn btn-lime btn-sm" onclick="App.processBlast('${esc(b.id)}')">Kirim Batch</button><button class="btn btn-danger btn-sm" onclick="App.stopBlast('${esc(b.id)}')">Stop</button></div>` : '-'}</td></tr>`).join('') + `</tbody></table>` : '<div class="empty-state"><h3>Belum ada riwayat blast</h3></div>';

    document.getElementById('nfQueueWrap').innerHTML = (S.cache.queue || []).length ? `<table class="data-table"><thead><tr><th>Waktu</th><th>Kanal</th><th>Tujuan</th><th>Event</th><th>Status</th><th>Respon</th></tr></thead><tbody>` +
      S.cache.queue.slice(0, 60).map(q => `<tr><td class="tabular">${fmtDate(q.DibuatPada)}</td><td><span class="badge badge-muted">${esc(q.Kanal)}</span></td><td class="tabular">${esc(q.Tujuan)}</td><td><code>${esc(q.Event)}</code></td><td>${badge(q.Status)}</td><td>${esc(q.Respon || '-')}</td></tr>`).join('') + `</tbody></table>` : '<div class="empty-state"><h3>Antrean kosong</h3></div>';

    var c = S.cache.notifCfg;
    if (c) {
      var evRows = Object.keys(c.matriks || {}).map(k => {
        var m = c.matriks[k];
        return `<tr><td><strong>${esc(m.label)}</strong><div style="font-size:11px;color:var(--text-muted);"><code>${k}</code></div></td>
          <td style="text-align:center;"><input type="checkbox" class="mx-wa rbac-check" data-k="${k}" ${m.wa ? 'checked' : ''}></td>
          <td style="text-align:center;"><input type="checkbox" class="mx-em rbac-check" data-k="${k}" ${m.email ? 'checked' : ''}></td></tr>`;
      }).join('');
      document.getElementById('nfConfigWrap').innerHTML = `
        <form onsubmit="App.saveNotifConfig(event)">
          <div class="form-grid-2">
            <div>
              <label style="display:flex;align-items:center;gap:10px;margin-bottom:14px;"><label class="switch"><input id="ncWaOn" type="checkbox" ${c.waAktif ? 'checked' : ''}><span class="switch-slider"></span></label><strong>WhatsApp Gateway (Fonnte) AKTIF</strong></label>
              <div class="form-group"><label class="form-label">Token Fonnte (${c.tokenAda ? 'Tersimpan: ' + esc(c.tokenMask) : 'Belum diisi'})</label><input id="ncToken" type="password" class="form-control" placeholder="${c.tokenAda ? esc(c.tokenMask) + ' (kosongkan jika tidak diubah)' : 'Tempel token Fonnte'}"></div>
              <div class="form-grid-2"><div class="form-group"><label class="form-label">Batch Default</label><select id="ncBatch" class="form-select"><option value="10" ${c.batchDefault==10?'selected':''}>10</option><option value="20" ${c.batchDefault==20?'selected':''}>20</option><option value="50" ${c.batchDefault==50?'selected':''}>50</option></select></div>
              <div class="form-group"><label class="form-label">Jeda Detik</label><input id="ncJeda" class="form-control" value="${esc(c.jedaDetik)}"></div></div>
            </div>
            <div>
              <label style="display:flex;align-items:center;gap:10px;margin-bottom:14px;"><label class="switch"><input id="ncEmOn" type="checkbox" ${c.emailAktif ? 'checked' : ''}><span class="switch-slider"></span></label><strong>Notifikasi Email AKTIF</strong> (Sisa kuota: ${c.quotaEmail}/hari)</label>
              <div class="form-group"><label class="form-label">Nama Pengirim Email</label><input id="ncPengirim" class="form-control" value="${esc(c.namaPengirim)}"></div>
              <div class="form-group"><label class="form-label">URL Aplikasi Publik (untuk {link})</label><input id="ncUrl" class="form-control" value="${esc(c.appUrl)}" placeholder="https://username.github.io/sim-madrasah/"></div>
              <div class="badge ${c.triggerAktif ? 'badge-ok' : 'badge-warn'}">${c.triggerAktif ? 'Trigger 1 menit aktif' : 'Trigger belum aktif — jalankan pasangTrigger()'}</div>
            </div>
          </div>
          <h4 style="margin:14px 0 8px;">Matriks Event Otomatis (On/Off per Kanal)</h4>
          <table class="data-table"><thead><tr><th>Kejadian</th><th style="text-align:center;">WA</th><th style="text-align:center;">Email</th></tr></thead><tbody>${evRows}</tbody></table>
          <div style="margin-top:14px;display:flex;gap:8px;flex-wrap:wrap;">
            <button type="submit" class="btn btn-forest"><i data-lucide="save"></i><span>Simpan Konfigurasi</span></button>
            <button type="button" class="btn btn-outline" onclick="App.checkFonnteDevice()">Cek Perangkat Fonnte</button>
          </div>
        </form>`;
    }
    icons();
  }
  function saveNotifConfig(e) {
    e.preventDefault();
    var matriks = {};
    document.querySelectorAll('.mx-wa').forEach(el => { var k = el.dataset.k; matriks[k] = { wa: el.checked, email: document.querySelector('.mx-em[data-k="' + k + '"]').checked }; });
    T('notif.configSave', {
      waAktif: document.getElementById('ncWaOn').checked, emailAktif: document.getElementById('ncEmOn').checked,
      token: document.getElementById('ncToken').value, batchDefault: Number(document.getElementById('ncBatch').value),
      jedaDetik: document.getElementById('ncJeda').value, namaPengirim: document.getElementById('ncPengirim').value,
      appUrl: document.getElementById('ncUrl').value, deteksiOtomatis: true, matriks
    }).then(res => { S.cache.notifCfg = res; toast('Konfigurasi WA/Email tersimpan!', 'success'); renderNotifikasi(); }).catch(err => toast(err.message, 'error'));
  }
  function checkFonnteDevice() {
    Q('wa.device', {}, { paksa: true }).then(r => toast('Perangkat: ' + (r.device_status || r.reason || JSON.stringify(r)), r.status ? 'success' : 'warning')).catch(err => toast(err.message, 'error'));
  }
  function loadBlastFromCrm() {
    Q('crm.list', {}).then(list => {
      S.blastAudience = (list || []).filter(k => k.NoWA && k.OptOut !== 'YA').map(k => ({ nama: k.Nama, hp: k.NoWA, statusWA: k.StatusWA, checked: true }));
      renderBlastAudience(); toast(S.blastAudience.length + ' kontak CRM dimuat.', 'success');
    });
  }
  function renderBlastAudience() {
    var list = S.blastAudience || [];
    document.getElementById('blastSummary').textContent = list.filter(x => x.checked).length + ' terpilih dari ' + list.length + ' penerima.';
    document.getElementById('blastAudienceWrap').innerHTML = list.length ? `<table class="data-table"><thead><tr><th></th><th>Nama</th><th>WhatsApp</th><th>Status</th></tr></thead><tbody>` +
      list.map((a, i) => `<tr><td><input type="checkbox" class="rbac-check" ${a.checked ? 'checked' : ''} onchange="App.toggleBlastRec(${i},this.checked)"></td><td>${esc(a.nama)}</td><td class="tabular">${esc(a.hp)}</td><td><span class="wa-badge ${a.statusWA === 'Terdaftar' ? 'ya' : a.statusWA === 'Tidak Terdaftar' ? 'tidak' : 'belum'}">${esc(a.statusWA || '?')}</span></td></tr>`).join('') + `</tbody></table>` : '<div style="font-size:12.5px;color:var(--text-muted);padding:12px;">Klik "Muat dari CRM" untuk memilih penerima.</div>';
  }
  function toggleBlastRec(i, c) { S.blastAudience[i].checked = c; document.getElementById('blastSummary').textContent = S.blastAudience.filter(x => x.checked).length + ' terpilih dari ' + S.blastAudience.length + ' penerima.'; }
  function setBlastBatch(n) { S.blastBatch = n; document.querySelectorAll('#blBatchSeg button').forEach(b => b.classList.toggle('active', Number(b.dataset.b) === n)); }
  function updateBlastPreview() { var t = document.getElementById('blPesan').value; document.getElementById('blPreview').textContent = t.replace(/\{nama\}/g, 'Bapak Hasan Basri'); }
  function validateSelectedWa() {
    var nums = S.blastAudience.filter(x => x.checked).map(x => x.hp).slice(0, 50);
    if (!nums.length) return toast('Muat penerima dulu.', 'warning');
    T('wa.validate', { nomor: nums }).then(res => {
      S.blastAudience.forEach(a => { if (res.hasil[a.hp]) a.statusWA = res.hasil[a.hp]; });
      renderBlastAudience(); toast(`Selesai mengecek ${res.dicek} nomor WA.`, 'success');
    }).catch(err => toast(err.message, 'error'));
  }
  function startBlast() {
    var rec = S.blastAudience.filter(x => x.checked);
    if (!rec.length) return toast('Pilih penerima terlebih dahulu.', 'warning');
    T('wa.blastCreate', { judul: document.getElementById('blJudul').value, pesan: document.getElementById('blPesan').value, ukuranBatch: S.blastBatch, jeda: document.getElementById('blJeda').value, penerima: rec }, { lengkap: true, sesudah: [['wa.blastList', {}], ['notif.queue', {}]] }).then(res => {
      if (res.sesudah && res.sesudah[0] && res.sesudah[0].ok) S.cache.blasts = res.sesudah[0].data;
      if (res.sesudah && res.sesudah[1] && res.sesudah[1].ok) S.cache.queue = res.sesudah[1].data;
      renderNotifikasi(); toast('Blast dimulai untuk ' + res.data.total + ' nomor!', 'success');
    }).catch(err => toast(err.message, 'error'));
  }
  function processBlast(id) { T('wa.blastProcess', { blastId: id }, { lengkap: true, sesudah: [['wa.blastList', {}]] }).then(res => { if (res.sesudah && res.sesudah[0] && res.sesudah[0].ok) S.cache.blasts = res.sesudah[0].data; renderNotifikasi(); toast('Diproses: ' + res.data.terkirim + ' terkirim.', 'success'); }); }
  function stopBlast(id) { T('wa.blastStop', { blastId: id }, { lengkap: true, sesudah: [['wa.blastList', {}]] }).then(res => { if (res.sesudah && res.sesudah[0] && res.sesudah[0].ok) S.cache.blasts = res.sesudah[0].data; renderNotifikasi(); toast('Blast dihentikan.', 'warning'); }); }
  function processQueueNow() { T('notif.processNow', {}, { lengkap: true, sesudah: [['notif.queue', {}]] }).then(res => { if (res.sesudah && res.sesudah[0] && res.sesudah[0].ok) S.cache.queue = res.sesudah[0].data; renderNotifikasi(); toast('Antrean diproses: ' + (res.data.terkirim || 0) + ' terkirim.', 'success'); }); }
  function retryFailedNotif() { T('notif.retry', {}, { lengkap: true, sesudah: [['notif.queue', {}]] }).then(res => { if (res.sesudah && res.sesudah[0] && res.sesudah[0].ok) S.cache.queue = res.sesudah[0].data; renderNotifikasi(); toast(res.data.retried + ' pesan diantrekan ulang.', 'info'); }); }

  function renderCrm() {
    var st = S.cache.crmStats || {};
    document.getElementById('crmKpi6').innerHTML = [
      ['Total Kontak', st.total || 0, 'blue'], ['WA Terdaftar', st.waTerdaftar || 0, 'mint'],
      ['Email Valid', st.emailValid || 0, 'lime'], ['Belum Cek WA', st.belumCek || 0, 'amber'],
      ['Opt-out', st.optOut || 0, 'rose'], ['Duplikat', st.duplikat || 0, 'forest']
    ].map(x => `<div class="kpi-card" style="cursor:default;"><div class="kpi-label">${x[0]}</div><div class="kpi-value">${x[1]}</div></div>`).join('');
    var q = (document.getElementById('crmSearch').value || '').toLowerCase();
    var seg = document.getElementById('crmSegmen').value, swa = document.getElementById('crmStatusWa').value;
    var rows = (S.cache.crm || []).filter(k => (!seg || k.Segmen === seg) && (!swa || (swa === 'BELUM' ? !k.StatusWA : k.StatusWA === swa)) && (!q || (k.Nama + ' ' + k.Email + ' ' + k.NoWA).toLowerCase().includes(q)));
    document.getElementById('crmTableWrap').innerHTML = rows.length ? `<table class="data-table"><thead><tr><th></th><th>Nama &amp; Segmen</th><th>Email</th><th>WhatsApp</th><th>Tag</th><th>Pesan</th><th>Opt-out</th><th>Aksi</th></tr></thead><tbody>` +
      rows.map(k => `<tr><td><input type="checkbox" class="rbac-check" ${S.selectedCrm.has(k.id) ? 'checked' : ''} onchange="App.toggleCrm('${esc(k.id)}',this.checked)"></td><td><strong>${esc(k.Nama)}</strong><div style="font-size:11px;color:var(--text-muted);">${esc(k.Segmen)}</div></td><td>${esc(k.Email || '-')}</td><td class="tabular">${esc(k.NoWA || '-')} ${badge(k.StatusWA || 'Belum')}</td><td>${esc(k.Tag || '-')}</td><td class="tabular">${k.JumlahPesan || 0}</td><td>${k.OptOut === 'YA' ? badge('Opt-out') : '-'}</td><td><button class="btn btn-outline btn-sm" onclick="App.openCrmDetail('${esc(k.id)}')">Detail</button></td></tr>`).join('') + `</tbody></table>` : '<div class="empty-state"><h3>Belum ada kontak CRM</h3></div>';
  }
  function toggleCrm(id, c) { if (c) S.selectedCrm.add(id); else S.selectedCrm.delete(id); }
  function syncCrmNow() { T('crm.sync', {}, { lengkap: true, sesudah: [['crm.list', {}], ['crm.stats', {}]] }).then(res => { if (res.sesudah[0]?.ok) S.cache.crm = res.sesudah[0].data; if (res.sesudah[1]?.ok) S.cache.crmStats = res.sesudah[1].data; renderCrm(); toast('Sinkron CRM +' + res.data.ditambah + ' baru, ' + res.data.diperbarui + ' ubah.', 'success'); }); }
  function openCrmAddModal() {
    modal('genericModal', 'Tambah Kontak Manual CRM',
      `<form id="fCrm" onsubmit="App.submitCrmAdd(event)"><div class="form-grid-2"><div class="form-group"><label class="form-label">Nama</label><input id="cmNm" class="form-control" required></div><div class="form-group"><label class="form-label">No. WhatsApp</label><input id="cmWa" class="form-control" placeholder="0812..."></div></div><div class="form-grid-2"><div class="form-group"><label class="form-label">Email</label><input id="cmEm" type="email" class="form-control"></div><div class="form-group"><label class="form-label">Tag</label><input id="cmTag" class="form-control" placeholder="Calon Wali, Donatur"></div></div></form>`,
      `<button class="btn btn-outline" onclick="App.closeModal('genericModal')">Batal</button><button class="btn btn-lime" onclick="document.getElementById('fCrm').requestSubmit()">Simpan</button>`);
  }
  function submitCrmAdd(e) {
    e.preventDefault();
    T('crm.save', { Nama: document.getElementById('cmNm').value, NoWA: document.getElementById('cmWa').value, Email: document.getElementById('cmEm').value, Tag: document.getElementById('cmTag').value }, { lengkap: true, sesudah: [['crm.list', {}], ['crm.stats', {}]] }).then(res => {
      if (res.sesudah[0]?.ok) S.cache.crm = res.sesudah[0].data; if (res.sesudah[1]?.ok) S.cache.crmStats = res.sesudah[1].data;
      closeModal('genericModal'); renderCrm(); toast('Kontak CRM ditambahkan!', 'success');
    });
  }
  function openCrmDetail(id) {
    Q('crm.detail', { id }, { paksa: true }).then(d => {
      modal('genericModal', 'Detail Kontak CRM — ' + d.kontak.Nama,
        `<div style="font-size:13px;margin-bottom:14px;"><strong>WA:</strong> ${esc(d.kontak.NoWA)} &bull; <strong>Email:</strong> ${esc(d.kontak.Email || '-')} &bull; <strong>Segmen:</strong> ${esc(d.kontak.Segmen)} &bull; <strong>Opt-out:</strong> ${esc(d.kontak.OptOut)}</div>
        <h4 style="margin:10px 0 6px;">Catat Interaksi Baru</h4>
        <div class="filter-bar" style="padding:0;border:none;background:transparent;box-shadow:none;margin-bottom:12px;">
          <input id="intTxt" class="form-control" style="flex:1;" placeholder="Ringkasan telepon / follow-up WA...">
          <button class="btn btn-lime btn-sm" onclick="App.saveCrmInteraksi('${esc(id)}')">Simpan</button>
        </div>
        <h4 style="margin:10px 0 6px;">Timeline Interaksi (${d.interaksi.length})</h4>
        ${d.interaksi.map(i => `<div style="padding:7px 10px;border-radius:8px;background:var(--bg-surface-alt);margin-bottom:6px;font-size:12.5px;"><strong>${esc(i.Kanal)}</strong> (${fmtDate(i.Tanggal)}) — ${esc(i.Ringkasan)}</div>`).join('') || '<small style="color:var(--text-muted);">Belum ada interaksi.</small>'}`,
        `<button class="btn btn-outline" onclick="App.closeModal('genericModal')">Tutup</button>`);
    });
  }
  function saveCrmInteraksi(id) {
    var txt = document.getElementById('intTxt').value.trim(); if (!txt) return;
    T('crm.interaksi', { KontakID: id, Kanal: 'WA Manual', Ringkasan: txt }).then(() => { toast('Interaksi tercatat!', 'success'); openCrmDetail(id); });
  }
  function bulkOptOut() {
    var ids = Array.from(S.selectedCrm); if (!ids.length) return toast('Centang kontak dulu.', 'warning');
    T('crm.bulk', { ids, aksi: 'optout' }, { lengkap: true, sesudah: [['crm.list', {}], ['crm.stats', {}]] }).then(res => {
      if (res.sesudah[0]?.ok) S.cache.crm = res.sesudah[0].data; if (res.sesudah[1]?.ok) S.cache.crmStats = res.sesudah[1].data;
      S.selectedCrm.clear(); renderCrm(); toast(ids.length + ' kontak di-set Opt-out.', 'warning');
    });
  }
  function sendSelectedCrmToBlast() {
    var ids = S.selectedCrm;
    var picked = (S.cache.crm || []).filter(k => ids.has(k.id) && k.NoWA && k.OptOut !== 'YA');
    if (!picked.length) return toast('Centang kontak ber-WA aktif dulu.', 'warning');
    S.blastAudience = picked.map(k => ({ nama: k.Nama, hp: k.NoWA, statusWA: k.StatusWA, checked: true }));
    go('notifikasi'); switchNfTab('blast'); toast(picked.length + ' kontak dikirim ke Blast WA!', 'success');
  }
  function checkCrmDuplicates() {
    Q('crm.duplicates', {}, { paksa: true }).then(groups => {
      modal('genericModal', 'Duplikat Kontak CRM (' + groups.length + ' grup)',
        groups.length ? groups.map(g => `<div style="padding:10px;border:1px solid var(--border-hairline);border-radius:10px;margin-bottom:8px;"><strong>No. WA: ${esc(g.noWa)}</strong> (${g.items.length} baris)<br>${g.items.map(i => esc(i.Nama + ' [' + i.Segmen + ']')).join(' • ')}<div style="margin-top:6px;"><button class="btn btn-forest btn-sm" onclick="App.mergeCrm('${esc(g.items[0].id)}',${esc(JSON.stringify(g.items.slice(1).map(x => x.id)))})">Gabungkan</button></div></div>`).join('') : '<p>Tidak ditemukan nomor WA ganda.</p>');
    });
  }
  function mergeCrm(utama, gabung) {
    T('crm.merge', { utama, gabung }, { lengkap: true, sesudah: [['crm.list', {}], ['crm.stats', {}]] }).then(res => {
      if (res.sesudah[0]?.ok) S.cache.crm = res.sesudah[0].data; if (res.sesudah[1]?.ok) S.cache.crmStats = res.sesudah[1].data;
      closeModal('genericModal'); renderCrm(); toast('Kontak duplikat digabungkan!', 'success');
    });
  }

  /* ---------- USERS, RBAC, MASTER KOP, RAHASIA, AUDIT, BACKUP, MIGRASI ---------- */
  function renderUsersRbac() {
    document.getElementById('usersWrap').innerHTML = `<table class="data-table"><thead><tr><th>Nama</th><th>Username</th><th>Peran</th><th>Status</th><th>Aksi</th></tr></thead><tbody>` +
      (S.cache.users || []).map(u => `<tr><td><strong>${esc(u.NamaLengkap)}</strong></td><td><code>${esc(u.Username)}</code></td><td>${badge(u.Role)}</td><td>${badge(u.Status)}</td><td><button class="btn btn-outline btn-sm" onclick="App.openUserModal('${esc(u.id)}')">Edit</button></td></tr>`).join('') + `</tbody></table>`;
    document.getElementById('rbacWrap').innerHTML = `<table class="data-table"><thead><tr><th>Peran</th><th>Modul</th><th>Lihat</th><th>Ubah</th><th>Ekspor</th></tr></thead><tbody>` +
      (S.cache.rbac || []).filter(r => r.Role !== 'SA').map(r => `<tr><td>${esc(r.Role)}</td><td><code>${esc(r.Modul)}</code></td>
        <td><input type="checkbox" class="rb-v rbac-check" data-id="${esc(r.id)}" ${r.CanView === true || String(r.CanView).toUpperCase() === 'TRUE' ? 'checked' : ''}></td>
        <td><input type="checkbox" class="rb-e rbac-check" data-id="${esc(r.id)}" ${r.CanEdit === true || String(r.CanEdit).toUpperCase() === 'TRUE' ? 'checked' : ''}></td>
        <td><input type="checkbox" class="rb-x rbac-check" data-id="${esc(r.id)}" ${r.CanExport === true || String(r.CanExport).toUpperCase() === 'TRUE' ? 'checked' : ''}></td></tr>`).join('') + `</tbody></table>`;
  }
  function openUserModal(id) {
    var ex = id ? S.cache.users.find(u => u.id === id) : null;
    modal('genericModal', ex ? 'Edit Akun' : 'Tambah Akun',
      `<form id="fUsr" onsubmit="App.submitUser(event)"><input type="hidden" id="uId" value="${esc(ex ? ex.id : '')}">
      <div class="form-grid-2"><div class="form-group"><label class="form-label">Username</label><input id="uUn" class="form-control" value="${esc(ex ? ex.Username : '')}" required></div>
      <div class="form-group"><label class="form-label">Nama Lengkap</label><input id="uNm" class="form-control" value="${esc(ex ? ex.NamaLengkap : '')}" required></div></div>
      <div class="form-grid-2"><div class="form-group"><label class="form-label">Peran</label><select id="uRole" class="form-select">${['SA','KEP','BEN','WAL','GRU'].map(r => `<option value="${r}" ${ex && ex.Role === r ? 'selected' : ''}>${r}</option>`).join('')}</select></div>
      <div class="form-group"><label class="form-label">Sandi ${ex ? '(kosong=tetap)' : '*'}</label><input id="uPass" type="password" class="form-control" ${ex ? '' : 'required minlength="6"'}></div></div></form>`,
      `<button class="btn btn-outline" onclick="App.closeModal('genericModal')">Batal</button><button class="btn btn-lime" onclick="document.getElementById('fUsr').requestSubmit()">Simpan</button>`);
  }
  function submitUser(e) {
    e.preventDefault();
    T('users.save', { id: document.getElementById('uId').value, Username: document.getElementById('uUn').value, NamaLengkap: document.getElementById('uNm').value, Role: document.getElementById('uRole').value, Password: document.getElementById('uPass').value }, { lengkap: true, sesudah: [['users.list', {}]] }).then(res => {
      if (res.sesudah[0]?.ok) S.cache.users = res.sesudah[0].data;
      closeModal('genericModal'); renderUsersRbac(); toast('Akun disimpan!', 'success');
    }).catch(err => toast(err.message, 'error'));
  }
  function saveRbacMatrix() {
    var rows = (S.cache.rbac || []).filter(r => r.Role !== 'SA').map(r => ({
      id: r.id,
      CanView: !!document.querySelector('.rb-v[data-id="' + r.id + '"]')?.checked,
      CanCreate: !!document.querySelector('.rb-e[data-id="' + r.id + '"]')?.checked,
      CanEdit: !!document.querySelector('.rb-e[data-id="' + r.id + '"]')?.checked,
      CanDelete: !!document.querySelector('.rb-e[data-id="' + r.id + '"]')?.checked,
      CanExport: !!document.querySelector('.rb-x[data-id="' + r.id + '"]')?.checked
    }));
    T('rbac.save', { rows }).then(res => { S.cache.rbac = res; toast('Matriks RBAC diperbarui!', 'success'); });
  }

  function renderMasterKop() {
    var b = (S.boot && S.boot.branding) || {};
    document.getElementById('masterWrap').innerHTML = `
      <form onsubmit="App.submitMaster(event)">
        <div class="form-grid-2">
          <div class="form-group"><label class="form-label">Nama Madrasah</label><input id="mNm" class="form-control" value="${esc(b.NAMA_MADRASAH || '')}"></div>
          <div class="form-group"><label class="form-label">Tahun Ajaran Aktif</label><input id="mTa" class="form-control" value="${esc(b.TA_AKTIF || '')}"></div>
          <div class="form-group"><label class="form-label">NSM</label><input id="mNsm" class="form-control" value="${esc(b.NSM || '')}"></div>
          <div class="form-group"><label class="form-label">NPSN</label><input id="mNpsn" class="form-control" value="${esc(b.NPSN || '')}"></div>
          <div class="form-group"><label class="form-label">Alamat</label><input id="mAlmt" class="form-control" value="${esc(b.ALAMAT || '')}"></div>
          <div class="form-group"><label class="form-label">Info Rekening</label><input id="mRek" class="form-control" value="${esc(b.INFO_REKENING || '')}"></div>
          <div class="form-group"><label class="form-label">Jam Masuk Guru</label><input id="mIn" type="time" class="form-control" value="${esc(b.JAM_MASUK_GURU || '07:00')}"></div>
          <div class="form-group"><label class="form-label">Toleransi (menit)</label><input id="mTol" type="number" class="form-control" value="${esc(b.TOLERANSI_MENIT || 10)}"></div>
        </div>
        <button type="submit" class="btn btn-forest"><i data-lucide="save"></i><span>Simpan Pengaturan Madrasah</span></button>
      </form>
      <hr style="margin:20px 0;border:none;border-top:1px solid var(--border-hairline);">
      <h4 style="margin:0 0 8px;">Rahasia Script Properties (Allowlist Ketat — Zero Literal Secrets)</h4>
      <div class="form-grid-2">
        <div class="form-group"><label class="form-label">FONNTE_TOKEN (${b.FONNTE_TOKEN_ADA ? 'Tersamar: ' + esc(b.FONNTE_TOKEN_MASK) : 'Kosong'})</label><div style="display:flex;gap:8px;"><input id="secFonnte" type="password" class="form-control" placeholder="Token baru..."><button class="btn btn-outline btn-sm" onclick="App.saveSecret('FONNTE_TOKEN','secFonnte')">Simpan</button></div></div>
        <div class="form-group"><label class="form-label">GOOGLE_CLIENT_ID (Opsional OAuth)</label><div style="display:flex;gap:8px;"><input id="secGcid" class="form-control" value="${esc(b.GOOGLE_CLIENT_ID || '')}" placeholder="1234...apps.googleusercontent.com"><button class="btn btn-outline btn-sm" onclick="App.saveSecret('GOOGLE_CLIENT_ID','secGcid')">Simpan</button></div></div>
      </div>`;
    icons();
  }
  function submitMaster(e) {
    e.preventDefault();
    T('settings.save', { NAMA_MADRASAH: document.getElementById('mNm').value, TA_AKTIF: document.getElementById('mTa').value, NSM: document.getElementById('mNsm').value, NPSN: document.getElementById('mNpsn').value, ALAMAT: document.getElementById('mAlmt').value, INFO_REKENING: document.getElementById('mRek').value, JAM_MASUK_GURU: document.getElementById('mIn').value, TOLERANSI_MENIT: document.getElementById('mTol').value }).then(br => {
      S.boot.branding = br; applyBoot(S.boot); toast('Pengaturan madrasah diperbarui!', 'success');
    });
  }
  function saveSecret(key, inputId) {
    var val = document.getElementById(inputId).value;
    T('admin.simpanRahasia', { key, value: val }).then(r => {
      toast('Rahasia ' + key + ' tersimpan aman (' + r.mask + ').', 'success');
      if (key === 'FONNTE_TOKEN') { S.boot.branding.FONNTE_TOKEN_ADA = r.ada; S.boot.branding.FONNTE_TOKEN_MASK = r.mask; renderMasterKop(); }
    }).catch(err => toast(err.message, 'error'));
  }

  function renderAuditBackup() {
    document.getElementById('backupWrap').innerHTML = S.cache.backups.length ? `<table class="data-table"><thead><tr><th>Berkas</th><th>Tanggal</th><th>Buka</th></tr></thead><tbody>` + S.cache.backups.map(b => `<tr><td><strong>${esc(b.name)}</strong></td><td class="tabular">${fmtDate(b.createdAt)}</td><td><a class="btn btn-outline btn-sm" href="${esc(b.url)}" target="_blank" rel="noopener">Drive</a></td></tr>`).join('') + `</tbody></table>` : '<div class="empty-state"><h3>Belum ada backup</h3></div>';
    document.getElementById('auditWrap').innerHTML = `<table class="data-table"><thead><tr><th>Waktu</th><th>User</th><th>Modul</th><th>Aksi</th><th>Ringkasan</th></tr></thead><tbody>` + S.cache.audit.slice(0, 60).map(a => `<tr><td class="tabular">${fmtDate(a.Timestamp)}</td><td>${esc(a.NamaUser)}</td><td><code>${esc(a.Modul)}</code></td><td>${badge(a.Aksi)}</td><td>${esc(a.Ringkasan)}</td></tr>`).join('') + `</tbody></table>`;
  }
  function runBackupNow() { T('backup.run', {}, { lengkap: true, sesudah: [['backup.list', {}]] }).then(res => { if (res.sesudah[0]?.ok) S.cache.backups = res.sesudah[0].data; renderAuditBackup(); toast('Backup Drive selesai!', 'success'); }); }
  function runMigrasi(dryRun) {
    var src = document.getElementById('migSourceId').value.trim(); if (!src) return toast('Masukkan ID/URL spreadsheet lama.', 'warning');
    T('migrasi.run', { sourceId: src, dryRun }).then(res => {
      document.getElementById('migOut').innerHTML = `<div style="font-weight:700;margin-bottom:6px;">${esc(res.sourceName)} (${res.dryRun ? 'Dry-Run' : 'Selesai'})</div><table class="data-table"><thead><tr><th>Sheet</th><th>Baru</th><th>Ubah</th><th>Lewat</th></tr></thead><tbody>` +
        res.summary.map(s => `<tr><td>${esc(s.target)}</td><td>${s.inserted}</td><td>${s.updated}</td><td>${s.skipped}</td></tr>`).join('') + `</tbody></table>`;
      toast(res.dryRun ? 'Pindai dry-run selesai.' : 'Migrasi delta-sync selesai!', 'success');
    }).catch(err => toast(err.message, 'error'));
  }

  /* ---------- Search, Theme, Sidebar, Exports ---------- */
  function globalSearch(q) {
    var box = document.getElementById('globalSearchResults'), t = String(q || '').toLowerCase().trim();
    if (t.length < 2) { box.classList.add('hidden'); return; }
    var res = [];
    (S.cache.siswa || []).filter(s => (s.NamaSiswa + ' ' + s.NIS).toLowerCase().includes(t)).slice(0, 5).forEach(s => res.push({ l: s.NamaSiswa, s: 'Siswa • ' + kelasNm(s.KelasID), fn: () => go('buku_induk') }));
    (S.boot && S.boot.guru || []).filter(g => g.NamaGuru.toLowerCase().includes(t)).slice(0, 4).forEach(g => res.push({ l: g.NamaGuru, s: 'Guru • ' + g.Jabatan, fn: () => go('guru') }));
    w.__gsFn = res.map(x => x.fn);
    box.innerHTML = res.length ? res.map((r, i) => `<button class="search-result-item" onclick="document.getElementById('globalSearchResults').classList.add('hidden');window.__gsFn[${i}]();"><div><strong>${esc(r.l)}</strong><div style="font-size:11px;color:var(--text-muted);">${esc(r.s)}</div></div></button>`).join('') : '<div style="padding:10px;text-align:center;color:var(--text-muted);">Tidak ditemukan.</div>';
    box.classList.remove('hidden');
  }
  function toggleTheme() {
    var cur = document.documentElement.getAttribute('data-theme') || 'light';
    var nxt = cur === 'light' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', nxt);
    localStorage.setItem('simm_theme_v2', nxt);
    document.getElementById('themeIco').setAttribute('data-lucide', nxt === 'dark' ? 'sun' : 'moon');
    icons(); if (S.sec === 'dashboard') renderDashboard();
  }
  function toggleCollapse() { document.getElementById('sidebar').classList.toggle('collapsed'); }
  function toggleMenu() { if (w.innerWidth < 1024) { document.getElementById('sidebar').classList.toggle('mobile-open'); document.getElementById('sidebarBackdrop').classList.toggle('show'); } else toggleCollapse(); }
  function closeMobileSidebar() { document.getElementById('sidebar').classList.remove('mobile-open'); document.getElementById('sidebarBackdrop').classList.remove('show'); }
  function exportDashboardExcel() { xlsxDownload((S.cache.dash && S.cache.dash.tagihan) || [], 'Tagihan_Dashboard.xlsx', 'Tagihan'); }
  function exportPresensiExcel() { xlsxDownload(S.cache.pre || [], 'Presensi_Guru.xlsx', 'Presensi'); }
  function exportPresensiPdf() {
    var { jsPDF } = w.jspdf, doc = new jsPDF();
    doc.text((S.boot.branding.NAMA_MADRASAH || 'Madrasah') + ' - Rekap Presensi Guru', 14, 16);
    doc.autoTable({ startY: 22, head: [['Tanggal','Guru','Masuk','Pulang','Status']], body: (S.cache.pre || []).map(p => [fmtDate(p.Tanggal), guruNm(p.GuruID), p.JamMasuk || '-', p.JamPulang || '-', p.Status]), headStyles: { fillColor: [24,50,35] } });
    doc.save('Rekap_Presensi.pdf'); toast('PDF diunduh.', 'success');
  }
  function exportTagihanExcel() { xlsxDownload((S.cache.billing && S.cache.billing.tagihan) || [], 'Tagihan_SIM_Madrasah.xlsx', 'Tagihan'); }
  function exportSiswaExcel() { xlsxDownload(S.cache.siswa || [], 'Buku_Induk_Siswa.xlsx', 'Siswa'); }
  function exportCrmExcel() { xlsxDownload(S.cache.crm || [], 'CRM_Kontak.xlsx', 'CRM'); }

  w.App = {
    handleLogin, logout, go, refreshCurrent, toggleTheme, toggleCollapse, toggleMenu, closeMobileSidebar, closeModal, installPwa, globalSearch,
    renderDashboard, exportDashboardExcel,
    renderPresensi, openPresensiModal, submitPresensi, openImportPresensi, parsePreFile, execImpPre, exportPresensiExcel, exportPresensiPdf,
    switchTgTab, showBukti, verifyGrup, openTerbitModal, submitTerbit, openBayarModal, recalcBayar, submitBayar, cancelTagihan, openDiscountModal, submitDiscount, delDiscount, openReminderModal, runReminder, openReceiptPdf, openReceiptThermal, exportTagihanExcel,
    switchStTab, loadSelectedModel, renderStPreview, saveModel, resetModel, savePrinterSettings, testThermalPrint,
    renderSiswa, openSiswaModal, submitSiswa, exportSiswaExcel,
    renderRdm, validateRdmKelas, downloadRdmTemplate, openImportRdm, parseRdmFile, execImpRdm,
    openKelasModal, submitKelas, openMutasiModal, submitMutasi,
    openGuruModal, submitGuru,
    switchNfTab, saveNotifConfig, checkFonnteDevice, loadBlastFromCrm, toggleBlastRec, setBlastBatch, updateBlastPreview, validateSelectedWa, startBlast, processBlast, stopBlast, processQueueNow, retryFailedNotif,
    renderCrm, toggleCrm, syncCrmNow, openCrmAddModal, submitCrmAdd, openCrmDetail, saveCrmInteraksi, bulkOptOut, sendSelectedCrmToBlast, checkCrmDuplicates, mergeCrm, exportCrmExcel,
    openUserModal, submitUser, saveRbacMatrix, submitMaster, saveSecret, runBackupNow, runMigrasi
  };

  document.addEventListener('DOMContentLoaded', init);
})(window);
