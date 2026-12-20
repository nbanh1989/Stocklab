/* =====================================================================
 * PHẦN "PHÂN TÍCH MÃ" BÊN DƯỚI BIỂU ĐỒ
 *   - Tổng quan kỹ thuật  - Sóng & mô hình  - Bối cảnh dòng tiền
 *   - Lịch sử tín hiệu robot  - Bộ lọc tín hiệu (quét nhiều mã)
 * Phần tính toán nằm trong object Analysis (dùng lại được ở nơi khác).
 * ===================================================================== */
(function () {
  const CFG = window.APP_CONFIG;
  const A = {};

  /* =================== TÍNH TOÁN =================== */
  A.basic = (bars) => {
    const c = bars.map((b) => b.close), h = bars.map((b) => b.high), l = bars.map((b) => b.low), o = bars.map((b) => b.open), v = bars.map((b) => b.volume);
    const n = bars.length;
    return {
      bars, c, h, l, o, v, n, last: c[n - 1], prev: c[n - 2] ?? c[n - 1],
      sma20: TA.sma(c, 20), sma50: TA.sma(c, 50), sma100: TA.sma(c, 100), sma200: TA.sma(c, 200), ema20: TA.ema(c, 20),
      rsi: TA.rsi(c, 14), macd: TA.macd(c), stoch: TA.stoch(h, l, c), mfi: TA.mfi(h, l, c, v), bb: TA.bollinger(c), atr: TA.atr(h, l, c),
      obv: TA.obv(c, v), mcdx: TA.mcdx(c), volMa20: TA.sma(v, 20), volMa10: TA.sma(v, 10),
    };
  };
  const at = (a, k = 1) => a[a.length - k];

  // Chấm điểm 10 tiêu chí kỹ thuật -> khuyến nghị
  A.score = (x) => {
    const L = x.last;
    const checks = [
      { label: 'Giá trên SMA20', ok: L > at(x.sma20) },
      { label: 'Giá trên SMA50', ok: L > at(x.sma50) },
      { label: 'Giá trên SMA200', ok: at(x.sma200) != null && L > at(x.sma200) },
      { label: 'SMA20 nằm trên SMA50', ok: at(x.sma20) > at(x.sma50) },
      { label: 'MACD trên đường tín hiệu', ok: at(x.macd.macd) > at(x.macd.signal) },
      { label: 'MACD dương', ok: at(x.macd.macd) > 0 },
      { label: 'RSI trong vùng 50–70', ok: at(x.rsi) >= 50 && at(x.rsi) <= 70 },
      { label: 'Stochastic %K trên %D', ok: at(x.stoch.k) > at(x.stoch.d) },
      { label: 'MFI trên 50 (tiền vào)', ok: at(x.mfi) > 50 },
      { label: 'OBV tăng 20 phiên', ok: at(x.obv) > at(x.obv, 21) },
    ];
    const score = checks.filter((k) => k.ok).length;
    const r = score >= 8 ? ['MUA MẠNH', 'up', 'STRONG BUY'] : score >= 6 ? ['MUA TÍCH LŨY', 'up', 'ACCUMULATE'] : score >= 4 ? ['TRUNG TÍNH / QUAN SÁT', 'ref', 'NEUTRAL']
      : score >= 2 ? ['BÁN / HẠ TỶ TRỌNG', 'down', 'SELL'] : ['BÁN MẠNH', 'down', 'STRONG SELL'];
    return { checks, score, rating: r[0], cls: r[1], en: r[2] };
  };

  A.lastCross = (a, b, look = 30) => {
    for (let i = a.length - 1; i > Math.max(1, a.length - look); i--) {
      if ([a[i], b[i], a[i - 1], b[i - 1]].some((v) => v == null)) break;
      if (a[i] > b[i] && a[i - 1] <= b[i - 1]) return { type: 'golden', ago: a.length - 1 - i };
      if (a[i] < b[i] && a[i - 1] >= b[i - 1]) return { type: 'death', ago: a.length - 1 - i };
    }
    return null;
  };

  const pctl = (arr, p) => { if (!arr.length) return null; const s = [...arr].sort((a, b) => a - b); const k = (s.length - 1) * p; const f = Math.floor(k); return s[f] + (s[Math.min(f + 1, s.length - 1)] - s[f]) * (k - f); };

  A.waves = (bars, mult = 3) => {
    const x = A.basic(bars);
    const z = TA.zigzag(x.h, x.l, { mult });
    const piv = z.pivots; const n = bars.length; const L = x.last;
    const legs = [];
    for (let k = 1; k < piv.length; k++) legs.push({ from: piv[k - 1], to: piv[k], pct: (piv[k].price / piv[k - 1].price - 1) * 100, len: piv[k].i - piv[k - 1].i });
    const ups = legs.filter((g) => g.pct > 0), downs = legs.filter((g) => g.pct < 0);
    const highs = piv.filter((p) => p.type === 'H'), lows = piv.filter((p) => p.type === 'L');
    let structure = 'Đi ngang / tích lũy', sCls = 'ref';
    if (highs.length >= 2 && lows.length >= 2) {
      const hh = at(highs).price > at(highs, 2).price, hl = at(lows).price > at(lows, 2).price;
      if (hh && hl) { structure = 'Xu hướng tăng — đỉnh & đáy cao dần'; sCls = 'up'; }
      else if (!hh && !hl) { structure = 'Xu hướng giảm — đỉnh & đáy thấp dần'; sCls = 'down'; }
      else if (hl && !hh) structure = 'Tam giác hội tụ — đáy cao dần, đỉnh thấp dần';
      else structure = 'Mở rộng biên độ — đỉnh cao dần, đáy thấp dần';
    }
    // đếm nhịp tăng kể từ đáy thấp nhất 250 phiên
    const recentLows = lows.filter((p) => p.i >= n - 250);
    let legNo = null;
    if (recentLows.length) {
      const base = recentLows.reduce((a, p) => (p.price < a.price ? p : a));
      const lastP = at(piv);
      legNo = piv.filter((p) => p.type === 'H' && p.i > base.i).length + (lastP && lastP.type === 'L' && lastP.i >= base.i ? 1 : 0);
      if (lastP && lastP.type === 'H') legNo = Math.max(1, legNo);
    }
    // Fibonacci
    const fib = { retr: [], ext: [], invalid: null, mode: '' };
    const p1 = at(piv), p2 = at(piv, 2), p3 = at(piv, 3);
    if (p1 && p2) {
      if (p1.type === 'H') {
        fib.mode = 'Điều chỉnh của nhịp tăng gần nhất';
        [0.236, 0.382, 0.5, 0.618, 0.786].forEach((r) => fib.retr.push({ r, price: p1.price - r * (p1.price - p2.price) }));
        fib.invalid = p2.price;
      } else {
        fib.mode = 'Hồi phục của nhịp giảm gần nhất';
        [0.236, 0.382, 0.5, 0.618, 0.786].forEach((r) => fib.retr.push({ r, price: p1.price + r * (p2.price - p1.price) }));
        if (p3) [1, 1.618, 2.618].forEach((f) => fib.ext.push({ f, price: p1.price + f * (p2.price - p3.price) }));
        fib.invalid = p1.price;
      }
    }
    const cur = z.last ? { dir: z.last.type === 'H' ? 'up' : 'down', from: p1, pct: p1 ? (L / p1.price - 1) * 100 : null, len: p1 ? n - 1 - p1.i : null } : null;
    const stats = {
      up: { p50: pctl(ups.map((g) => g.pct), 0.5), p75: pctl(ups.map((g) => g.pct), 0.75), p90: pctl(ups.map((g) => g.pct), 0.9), len: pctl(ups.map((g) => g.len), 0.5), n: ups.length },
      down: { p50: pctl(downs.map((g) => g.pct), 0.5), p75: pctl(downs.map((g) => g.pct), 0.25), p90: pctl(downs.map((g) => g.pct), 0.1), len: pctl(downs.map((g) => g.len), 0.5), n: downs.length },
    };
    const lv = TA.levels(bars, { lookback: 300, tolPct: 1.5 });
    const res = lv.filter((q) => q.price > L * 1.003).sort((a, b) => a.price - b.price).slice(0, 4);
    const sup = lv.filter((q) => q.price < L * 0.997).sort((a, b) => b.price - a.price).slice(0, 4);
    return { x, piv, last: z.last, legs, structure, sCls, legNo, fib, cur, stats, res, sup };
  };

  // Nhận diện mô hình giá đơn giản
  A.patterns = (bars, x) => {
    x = x || A.basic(bars);
    const out = []; const n = x.n; if (n < 60) return out;
    const { c, h, l } = x; const L = x.last; const atr = at(x.atr) || L * 0.02;
    const { highs, lows } = TA.pivotPoints(h, l, 5, 5);
    const rl = lows.filter((i) => i > n - 300), rh = highs.filter((i) => i > n - 300);
    const mk = (o) => { if (o.dir === 'up') o.rr = o.entry > o.stop ? (o.target - o.entry) / (o.entry - o.stop) : null; else o.rr = o.stop > o.entry ? (o.entry - o.target) / (o.stop - o.entry) : null; out.push(o); };
    // 1. nền giá 20 phiên
    const hh20 = Math.max(...h.slice(n - 21, n - 1)), ll20 = Math.min(...l.slice(n - 21, n - 1));
    if (L > hh20) mk({ name: 'Phá vỡ nền giá 20 phiên', dir: 'up', status: 'Vừa phá vỡ', i: n - 1, entry: hh20, stop: Math.max(ll20, hh20 - 2 * atr), target: hh20 + (hh20 - ll20) });
    else if (L < ll20) mk({ name: 'Thủng nền giá 20 phiên', dir: 'down', status: 'Vừa thủng', i: n - 1, entry: ll20, stop: Math.min(hh20, ll20 + 2 * atr), target: ll20 - (hh20 - ll20) });
    // 2. đường xu hướng qua 2 đáy / 2 đỉnh gần nhất
    if (rl.length >= 2) {
      const [a, b] = rl.slice(-2);
      if (l[b] > l[a]) {
        const v = l[b] + ((l[b] - l[a]) / (b - a)) * (n - 1 - b);
        if (L < v) mk({ name: 'Gãy trend tăng (thủng hỗ trợ trend)', dir: 'down', status: 'Đã gãy', i: n - 1, entry: v, stop: v + atr, target: l[b] });
        else mk({ name: 'Hỗ trợ trend tăng còn hiệu lực', dir: 'up', status: 'Giá nằm trên trend', i: b, entry: v, stop: v - atr, target: Math.max(...h.slice(b, n)), info: true });
      }
    }
    if (rh.length >= 2) {
      const [a, b] = rh.slice(-2);
      if (h[b] < h[a]) {
        const v = h[b] + ((h[b] - h[a]) / (b - a)) * (n - 1 - b);
        if (L > v) mk({ name: 'Phá trend giảm (vượt kháng cự trend)', dir: 'up', status: 'Đã phá vỡ', i: n - 1, entry: v, stop: v - 1.5 * atr, target: h[a] });
        else mk({ name: 'Kháng cự trend giảm', dir: 'down', status: 'Giá dưới trend', i: b, entry: v, stop: v + atr, target: Math.min(...l.slice(b, n)), info: true });
      }
    }
    // 3. hai đáy / hai đỉnh
    if (rl.length >= 2) {
      const [a, b] = rl.slice(-2); const lo = Math.min(l[a], l[b]);
      const neck = Math.max(...h.slice(a, b + 1));
      if (Math.abs(l[b] / l[a] - 1) < 0.03 && b - a >= 10 && neck > lo * 1.05 && n - 1 - b < 60)
        mk({ name: 'Hai đáy (Double bottom)', dir: 'up', status: L > neck ? 'Đã phá vỡ đường viền cổ' : 'Đang hình thành', i: b, entry: neck, stop: lo - 0.5 * atr, target: neck + (neck - lo) });
    }
    if (rh.length >= 2) {
      const [a, b] = rh.slice(-2); const hi = Math.max(h[a], h[b]);
      const neck = Math.min(...l.slice(a, b + 1));
      if (Math.abs(h[b] / h[a] - 1) < 0.03 && b - a >= 10 && hi > neck * 1.05 && n - 1 - b < 60)
        mk({ name: 'Hai đỉnh (Double top)', dir: 'down', status: L < neck ? 'Đã thủng đường viền cổ' : 'Đang hình thành', i: b, entry: neck, stop: hi + 0.5 * atr, target: neck - (hi - neck) });
    }
    // 4. Bollinger co thắt
    const bw = x.bb.mid.map((m, i) => (m == null ? null : (x.bb.upper[i] - x.bb.lower[i]) / m));
    const recent = bw.slice(-120).filter((v) => v != null);
    if (recent.length > 60 && at(bw) <= Math.min(...recent) * 1.08)
      mk({ name: 'Bollinger co thắt (sắp biến động mạnh)', dir: L >= at(x.bb.mid) ? 'up' : 'down', status: 'Chờ bùng nổ', i: n - 1, entry: L >= at(x.bb.mid) ? at(x.bb.upper) : at(x.bb.lower), stop: at(x.bb.mid), target: L >= at(x.bb.mid) ? at(x.bb.upper) + 2 * atr : at(x.bb.lower) - 2 * atr, info: true });
    return out;
  };

  // So sánh với chỉ số VN-Index
  A.relative = (bars, idxBars) => {
    if (!idxBars || !idxBars.length) return null;
    const m = new Map(idxBars.map((b) => [b.time, b.close]));
    const pairs = bars.map((b) => [b.close, m.get(b.time)]).filter((p) => p[1] != null);
    if (pairs.length < 30) return null;
    const N = pairs.length;
    const ret = (k, j) => (N - 1 - k >= 0 ? pairs[N - 1][j] / pairs[N - 1 - k][j] - 1 : null);
    const periods = [['1 tuần', 5], ['1 tháng', 21], ['3 tháng', 63], ['6 tháng', 126], ['1 năm', 252]].map(([label, k]) => {
      const s = ret(k, 0), i = ret(k, 1); return { label, s, i, diff: s == null || i == null ? null : (s - i) * 100 };
    });
    const rel = (k) => { const s = ret(k, 0), i = ret(k, 1); return s == null || i == null ? 0 : (1 + s) / (1 + i) - 1; };
    const w = 0.4 * rel(63) + 0.2 * rel(126) + 0.2 * rel(189) + 0.2 * rel(252);
    const score = Math.round(50 + 49 * Math.tanh(3 * w));
    const ratio = pairs.slice(-126).map((p) => p[0] / p[1]);
    // beta 120 phiên
    const rs = [], ri = [];
    for (let k = Math.max(1, N - 120); k < N; k++) { rs.push(pairs[k][0] / pairs[k - 1][0] - 1); ri.push(pairs[k][1] / pairs[k - 1][1] - 1); }
    const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;
    const ms = mean(rs), mi = mean(ri);
    let cov = 0, vari = 0; rs.forEach((v, k) => { cov += (v - ms) * (ri[k] - mi); vari += (ri[k] - mi) ** 2; });
    return { periods, score, ratio, beta: vari ? cov / vari : null };
  };

  A.risk = (x) => {
    const r = []; for (let i = Math.max(1, x.n - 60); i < x.n; i++) r.push(x.c[i] / x.c[i - 1] - 1);
    const m = r.reduce((a, v) => a + v, 0) / (r.length || 1);
    const vol = Math.sqrt(r.reduce((a, v) => a + (v - m) ** 2, 0) / (r.length || 1)) * Math.sqrt(252) * 100;
    let peak = -Infinity, mdd = 0; x.c.slice(-252).forEach((v) => { peak = Math.max(peak, v); mdd = Math.min(mdd, v / peak - 1); });
    return { atrPct: (at(x.atr) / x.last) * 100, vol, mdd: mdd * 100 };
  };

  window.Analysis = A;

  /* =================== GIAO DIỆN =================== */
  const TABS = [
    ['picks', 'Đề xuất mua', 'star'],
    ['paper', 'Tài khoản ảo', 'wallet'],
    ['alerts', 'Cảnh báo', 'bell'],
    ['council', 'Hội đồng Agent', 'grid'],
    ['fa', 'Cơ bản & chuyên gia', 'briefcase'],
    ['review', 'Rà soát & Tối ưu', 'refresh'],
    ['scan', 'Bộ lọc tín hiệu', 'filter'],
    ['overview', 'Tổng quan kỹ thuật', 'target'],
    ['wave', 'Sóng & mô hình', 'wave'],
    ['context', 'Bối cảnh dòng tiền', 'activity'],
    ['robots', 'Lịch sử robot', 'zap'],
    ['board', 'Bảng giá danh mục', 'bars'],
    ['mtf', 'Đa khung & tin tức', 'calendar'],
  ];
  // Menu 2 cấp trên máy tính (học theo FireAnt): 4 nhóm thay cho 12 tab cùng tầng
  const GROUPS = [
    ['market', 'Thị trường', ['picks', 'scan']],
    ['symbol', 'Mã', ['council', 'fa', 'mtf', 'overview', 'wave', 'context', 'robots']],
    ['portfolio', 'Danh mục', ['board', 'paper', 'alerts']],
    ['tools', 'Công cụ', ['review']],
  ];
  const groupOf = (tab) => (GROUPS.find((g) => g[2].includes(tab)) || GROUPS[1])[0];
  const P = (v, sym) => U.price(v, sym);
  const dist = (p, L) => U.pct((p / L - 1) * 100, 1);
  const row = (k, v, cls = '') => `<div class="kv"><span>${k}</span><b class="${cls}">${v}</b></div>`;

  class Panels {
    constructor(root, app, opt = {}) {
      this.root = root; this.app = app; this.opt = opt;
      const TB = opt.tabs ? TABS.filter((t) => opt.tabs.includes(t[0])) : TABS; this.key = opt.tabKey || 'panelTabV2';
      this.tab = U.store.get(this.key, opt.tabs ? opt.tabs[0] : 'council'); if (!TB.some((t) => t[0] === this.tab)) this.tab = TB[0][0];
      this.pivotKind = 'classic';
      this.waveMult = 3;
      this.scanRows = null; this.scanSort = { k: 'score', dir: -1 };
      this.grouped = !opt.tabs;
      root.innerHTML = `
        <div class="an-head">
          ${this.grouped ? `<div class="an-groups">${GROUPS.map(([g, l]) => `<button data-grp="${g}">${l}</button>`).join('')}</div>` : '<div class="an-title">PHÂN TÍCH MÃ <span class="badge sym"></span></div>'}
          <div class="an-tabs">${TB.map(([id, label, ic]) => `<button data-tab="${id}">${U.icon(ic, 13)} ${label}</button>`).join('')}</div>
        </div>
        <div class="an-body"></div>
        <div class="disclaimer">${U.icon('info', 13)} <span><b>Lưu ý:</b> Tín hiệu, mô hình, sóng và khuyến nghị ở đây được máy tính tự động từ dữ liệu giá quá khứ, không phải khuyến nghị mua/bán. Hãy tự kiểm tra trước khi ra quyết định.</span></div>`;
      this.body = U.$('.an-body', root);
      U.$('.an-tabs', root).onclick = (e) => { const b = e.target.closest('[data-tab]'); if (b) { this.tab = b.dataset.tab; U.store.set(this.key, this.tab); this.render(); } };
      if (this.grouped) U.$('.an-groups', root).onclick = (e) => { const b = e.target.closest('[data-grp]'); if (b) this.openGroup(b.dataset.grp); };
      // opt.stop: trên điện thoại, không để sự kiện lọt lên bộ xử lý chung của mobile.js (tránh xử lý 2 lần)
      root.addEventListener('click', (e) => { this.onClick(e); if (opt.stop) e.stopPropagation(); });
      root.addEventListener('change', (e) => { this.onChange(e); if (opt.stop) e.stopPropagation(); });
    }

    setData(d) { this.d = d; this.render(); }
    // mở 1 nhóm: về tab dùng gần nhất trong nhóm
    openGroup(g) {
      const G = GROUPS.find((x) => x[0] === g); if (!G) return;
      const last = U.store.get('panelGrpTab', {}) || {};
      this.tab = G[2].includes(last[g]) ? last[g] : G[2][0]; U.store.set(this.key, this.tab); this.render();
    }

    render() {
      U.$$('.an-tabs button', this.root).forEach((b) => b.classList.toggle('on', b.dataset.tab === this.tab));
      if (this.grouped) {
        const g = groupOf(this.tab); const G = GROUPS.find((x) => x[0] === g);
        U.$$('.an-groups button', this.root).forEach((b) => b.classList.toggle('on', b.dataset.grp === g));
        U.$$('.an-tabs button', this.root).forEach((b) => b.classList.toggle('hidden', !G[2].includes(b.dataset.tab)));
        const last = U.store.get('panelGrpTab', {}) || {}; if (last[g] !== this.tab) U.store.set('panelGrpTab', { ...last, [g]: this.tab });
        U.$$('#topNav [data-grp]').forEach((b) => b.classList.toggle('on', b.dataset.grp === g));
      }
      const d = this.d;
      const sb = U.$('.badge.sym', this.root); if (sb) sb.textContent = d ? d.symbol : '';
      if (this.tab === 'board') { this.renderBoard(); return; }
      if (this.tab === 'mtf') { this.renderMtf(); return; }
      clearInterval(this._bt); this._bt = null;
      if (this.tab === 'scan') { this.body.innerHTML = this.scanHtml(); return; }
      if (this.tab === 'council') { this.body.innerHTML = DecisionUI.council(this.app); return; }
      if (this.tab === 'review') { this.body.innerHTML = ReviewUI.html(this.app); return; }
      if (this.tab === 'fa') { this.body.innerHTML = FAUI.detail(this.app); FAUI.ensureExtra(this.app, () => { if (this.tab === 'fa') this.body.innerHTML = FAUI.detail(this.app); }); return; }
      if (this.tab === 'picks') { this.body.innerHTML = PicksUI.html(this.app); return; }
      if (this.tab === 'paper') { this.body.innerHTML = PaperUI.html(this.app); return; }
      if (this.tab === 'alerts') { this.body.innerHTML = Notify.html(this.app); if (window.Sync && Sync.on && !Notify.cfg) Notify.loadCfg().then(() => { if (this.tab === 'alerts') this.render(); }); return; }
      if (!d || !d.daily || d.daily.length < 30) { this.body.innerHTML = '<div class="empty">Chưa đủ dữ liệu nến ngày để phân tích mã này.</div>'; return; }
      try {
        if (this.tab === 'overview') this.body.innerHTML = this.overviewHtml();
        else if (this.tab === 'wave') this.body.innerHTML = this.waveHtml();
        else if (this.tab === 'context') this.body.innerHTML = this.contextHtml();
        else if (this.tab === 'robots') this.body.innerHTML = this.robotsHtml();
      } catch (e) { console.error(e); this.body.innerHTML = `<div class="empty">Lỗi khi phân tích: ${U.esc(e.message)}</div>`; }
    }

    /* ---------- Đa khung thời gian + tin tức, sự kiện ---------- */
    renderMtf() {
      const d = this.d; if (!d || !d.daily) { this.body.innerHTML = '<div class="empty">Đang tải…</div>'; return; }
      const sym = d.symbol; const r = MTF.cache[sym] && MTF.cache[sym].r; const n = MTF.news[sym];
      this.body.innerHTML = `<div class="an-grid two"><section class="card"><h4>${U.icon('layers', 14)} Đa khung thời gian · ${U.esc(sym)}</h4>${MTF.html(r)}
        <div class="note">Khung lớn xác nhận xu hướng cho khung nhỏ: mua khi tuần và ngày cùng tăng, dùng 60 phút để chọn điểm vào.</div></section>
        <section class="card"><h4>${U.icon('calendar', 14)} Tin tức & sự kiện quyền</h4>${MTF.newsHtml(n)}</section></div>`;
      const again = () => { if (this.tab === 'mtf' && this.d && this.d.symbol === sym) this.renderMtf(); };
      if (!r) MTF.load(sym, d.daily).then(again); if (!n) MTF.loadNews(sym).then(again);
    }

    /* ---------- Bảng giá danh mục (kiểu bảng điện, tự cập nhật) ---------- */
    renderBoard() {
      const list = this.app.state.watchlist || []; this.bq = this.bq || {};
      const draw = () => { if (this.tab !== 'board') return; this.body.innerHTML = `<div class="toolbar-line"><span class="muted small">${list.length} mã · cập nhật ${this.bqAt ? U.hhmm(this.bqAt / 1000 + 7 * 3600) : '…'} · nguồn ${U.esc(DataAPI.source || 'VNDirect')}${U.isTradingTime() ? ' · tự làm mới' : ' · ngoài giờ'}</span><span class="grow"></span><span class="muted small">Tím = trần · Vàng = tham chiếu · Xanh lam = sàn</span></div>${Board.html(list, this.bq, { del: true })}<div class="note">Bấm 1 dòng để mở mã. Thêm/bỏ mã ở thanh bên phải → Danh mục theo dõi.</div>`; };
      const load = async () => { try { Object.assign(this.bq, await DataAPI.quotes(list)); this.bqAt = Date.now(); } catch (e) { /* */ } draw(); };
      draw(); load();
      clearInterval(this._bt); this._bt = setInterval(() => { if (this.tab !== 'board') { clearInterval(this._bt); return; } if (!document.hidden && U.isTradingTime()) load(); }, Math.max(10, CFG.refreshSeconds || 20) * 1000);
    }

    /* ---------- Tổng quan kỹ thuật ---------- */
    overviewHtml() {
      const { symbol: s, daily, quote, foreign, ratios } = this.d;
      const x = A.basic(daily); const L = x.last; const sc = A.score(x);
      const rsi = at(x.rsi);
      const zone = rsi < 30 ? ['Quá bán', 'up'] : rsi < 45 ? ['Yếu', 'down'] : rsi <= 55 ? ['Trung tính / Giằng co', 'ref'] : rsi <= 70 ? ['Tích cực', 'up'] : ['Quá mua', 'down'];
      const cross = A.lastCross(x.macd.macd, x.macd.signal, 40);
      const macdTxt = cross ? (cross.type === 'golden' ? `<b class="up">Golden Cross:</b> MACD cắt lên Signal (${cross.ago ? cross.ago + ' phiên trước' : 'phiên này'}) — tín hiệu MUA` : `<b class="down">Death Cross:</b> MACD cắt xuống Signal (${cross.ago ? cross.ago + ' phiên trước' : 'phiên này'}) — tín hiệu BÁN`)
        : at(x.macd.macd) > at(x.macd.signal) ? '<b class="up">MACD nằm trên Signal</b> — động lượng tích cực' : '<b class="down">MACD nằm dưới Signal</b> — động lượng yếu';
      const ma = [['SMA 20 ngày', at(x.sma20)], ['SMA 50 ngày', at(x.sma50)], ['SMA 200 ngày (dài hạn)', at(x.sma200)], ['EMA 20 ngày', at(x.ema20)]];
      const lastBar = daily[daily.length - 1];
      const pv = TA.pivots(lastBar.high, lastBar.low, lastBar.close, this.pivotKind);
      const bbU = at(x.bb.upper), bbM = at(x.bb.mid), bbL = at(x.bb.lower);
      const pB = (L - bbL) / (bbU - bbL) * 100;
      const f0 = foreign && foreign[0];
      let own = null;
      if (f0 && ratios && ratios.marketCap && quote && quote.close) {
        const shares = ratios.marketCap / quote.close;
        if (shares > 0 && f0.totalRoom) own = { pct: ((f0.totalRoom - f0.currentRoom) / shares) * 100, lim: (f0.totalRoom / shares) * 100 };
      }
      const nn10 = (foreign || []).slice(0, 10).reverse();
      const nnSum = nn10.reduce((a, f) => a + (f.netVal || 0), 0);
      const meterPos = (sc.score / 10) * 100;
      return `
      <div class="an-grid">
        <section class="card">
          <h4>${U.icon('activity', 14)} Chỉ báo kỹ thuật & dao động</h4>
          <div class="sub-card">
            <div class="kv"><span>RSI (14 phiên):</span><b class="big ${zone[1]}">${U.num(rsi, 1)}</b></div>
            <div class="rsi-bar"><i style="left:${Math.max(0, Math.min(100, rsi))}%"></i></div>
            <div class="rsi-lbl"><span>30 Quá bán</span><b class="${zone[1]}">${zone[0]}</b><span>70 Quá mua</span></div>
          </div>
          <div class="sub-card">
            <div class="mini-h">MACD (12, 26, 9)</div><div class="macd-txt">${macdTxt}</div>
            <div class="kv2"><span>MACD: <b>${U.num(at(x.macd.macd), 2)}</b></span><span>Signal: <b>${U.num(at(x.macd.signal), 2)}</b></span><span>Hist: <b class="${U.cls(at(x.macd.hist))}">${U.num(at(x.macd.hist), 2)}</b></span></div>
          </div>
          <div class="sub-card">
            ${row('Stochastic %K / %D', `${U.num(at(x.stoch.k), 1)} / ${U.num(at(x.stoch.d), 1)}`, at(x.stoch.k) > at(x.stoch.d) ? 'up' : 'down')}
            ${row('MFI (14) — dòng tiền', U.num(at(x.mfi), 1), at(x.mfi) > 80 ? 'down' : at(x.mfi) < 20 ? 'up' : at(x.mfi) > 50 ? 'up' : 'down')}
            ${row('ATR (14) — biên độ TB', `${P(at(x.atr), s)} (${U.num(at(x.atr) / L * 100, 2)}%)`)}
          </div>
          <div class="sub-card">
            <div class="mini-h">Hệ thống đường trung bình</div>
            ${ma.map(([k, v]) => row(k + ':', v == null ? '—' : `${P(v, s)} <small>${dist(L, v)}</small>`, v == null ? '' : L >= v ? 'up' : 'down')).join('')}
          </div>
        </section>

        <section class="card">
          <h4>${U.icon('target', 14)} Các ngưỡng cản & hỗ trợ Pivot
            <span class="seg"><button data-pivot="classic" class="${this.pivotKind === 'classic' ? 'on' : ''}">Classic</button><button data-pivot="fibonacci" class="${this.pivotKind === 'fibonacci' ? 'on' : ''}">Fibonacci</button></span></h4>
          <div class="sub-card">
            ${row('Kháng cự 3 (R3):', P(pv.r3, s), 'down')}${row('Kháng cự 2 (R2):', P(pv.r2, s), 'down')}${row('Kháng cự 1 (R1):', P(pv.r1, s), 'down')}
            <div class="kv pp"><span>Điểm xoay Pivot (PP):</span><b class="ref">${P(pv.pp, s)}</b></div>
            ${row('Hỗ trợ 1 (S1):', P(pv.s1, s), 'up')}${row('Hỗ trợ 2 (S2):', P(pv.s2, s), 'up')}${row('Hỗ trợ 3 (S3):', P(pv.s3, s), 'up')}
            <div class="note">Tính từ phiên ${U.date(lastBar.time)}: H ${P(lastBar.high, s)} · L ${P(lastBar.low, s)} · C ${P(lastBar.close, s)}</div>
          </div>
          <div class="sub-card">
            <div class="mini-h">Dải Bollinger Bands (20, 2)</div>
            ${row('Dải trên (Upper):', P(bbU, s))}${row('Dải giữa (Middle):', P(bbM, s))}${row('Dải dưới (Lower):', P(bbL, s))}
            ${row('%B — vị trí giá trong dải:', U.num(pB, 0) + '%', pB > 100 ? 'down' : pB < 0 ? 'up' : '')}
          </div>
          <div class="meter ${sc.cls}">
            <div class="meter-h">Khuyến nghị kỹ thuật tổng hợp</div>
            <div class="meter-v">${sc.rating} <small>(${sc.en})</small></div>
            <div class="meter-bar"><i style="left:${meterPos}%"></i></div>
            <div class="meter-s">Điểm xu hướng: <b>${sc.score}/10</b> chỉ báo tích cực</div>
            <details><summary>Xem 10 tiêu chí</summary>${sc.checks.map((k) => `<div class="chk ${k.ok ? 'ok' : 'no'}">${k.ok ? '✓' : '✗'} ${k.label}</div>`).join('')}</details>
          </div>
        </section>

        <section class="card">
          <h4>${U.icon('globe', 14)} Biên độ & dòng tiền khối ngoại</h4>
          <div class="sub-card">
            <div class="mini-h">Biên độ giá trong phiên ${quote && quote.date ? '(' + U.esc(quote.date) + ')' : ''}</div>
            <div class="trio"><div class="ceil">Giá trần<b>${quote ? P(quote.ceil, s) : '—'}</b></div><div class="refb">Tham chiếu<b>${quote ? P(quote.ref, s) : '—'}</b></div><div class="floorb">Giá sàn<b>${quote ? P(quote.floor, s) : '—'}</b></div></div>
            ${quote ? row('Giá khớp / thay đổi:', `${P(quote.close, s)} <small class="${U.cls(quote.change)}">${U.signed(quote.change)} (${U.pct(quote.pct)})</small>`, U.cls(quote.change)) + row('KL khớp lệnh / GT:', `${U.vol(quote.volume)} · ${U.bil(quote.value)}`) : ''}
          </div>
          <div class="sub-card">
            <div class="mini-h">Giao dịch khối ngoại ${f0 ? '(' + U.esc(f0.date) + ')' : ''} ${f0 ? `<span class="tag ${f0.netVal >= 0 ? 'up' : 'down'}">${f0.netVal >= 0 ? 'MUA RÒNG' : 'BÁN RÒNG'}</span>` : ''}</div>
            ${f0 ? row('Mua khối ngoại:', U.num(f0.buyVol) + ' CP') + row('Bán khối ngoại:', U.num(f0.sellVol) + ' CP') + row('Giá trị Mua/Bán ròng:', U.bil(f0.netVal), U.cls(f0.netVal)) + row('KL ròng:', U.signed(f0.netVol) + ' CP', U.cls(f0.netVol)) : '<div class="note">Không có dữ liệu khối ngoại.</div>'}
            ${own ? row('Tỷ lệ sở hữu nước ngoài:', `${U.num(own.pct, 1)}% / ${U.num(own.lim, 0)}%`) : ''}
          </div>
          ${nn10.length ? `<div class="sub-card"><div class="mini-h">Ròng 10 phiên: <b class="${U.cls(nnSum)}">${U.bil(nnSum)}</b></div>${U.miniBars(nn10.map((f) => f.netVal))}</div>` : ''}
          ${ratios ? `<div class="sub-card"><div class="mini-h">Định giá</div>
            <div class="kv2"><span>P/E <b>${U.num(ratios.pe, 2)}</b></span><span>P/B <b>${U.num(ratios.pb, 2)}</b></span></div>
            <div class="kv2"><span>EPS 4Q <b>${U.num(ratios.eps, 0)}</b></span><span>BVPS <b>${U.num(ratios.bvps, 0)}</b></span></div>
            ${row('Vốn hoá:', U.bil(ratios.marketCap, 0))}</div>` : ''}
        </section>
      </div>`;
    }

    /* ---------- Sóng & mô hình ---------- */
    waveHtml() {
      const { symbol: s, daily } = this.d;
      const w = A.waves(daily, this.waveMult); const L = w.x.last;
      const pats = A.patterns(daily, w.x);
      const pivRows = w.piv.slice(-8).map((p, k, arr) => {
        const prev = k ? arr[k - 1] : null;
        return `<tr><td class="${p.type === 'H' ? 'down' : 'up'}">${p.type === 'H' ? 'Đỉnh' : 'Đáy'}</td><td>${U.date(daily[p.i].time)}</td><td>${P(p.price, s)}</td><td class="${prev ? U.cls(p.price - prev.price) : ''}">${prev ? U.pct((p.price / prev.price - 1) * 100, 1) : ''}</td><td>${prev ? p.i - prev.i + ' p' : ''}</td></tr>`;
      }).join('');
      const zzOn = this.app.state.indicators.some((x) => x.id === 'zigzag');
      return `
      <div class="toolbar-line">
        <span class="muted">Tính trên ${daily.length} nến ngày, ngưỡng đảo chiều</span>
        <select data-wave-mult class="input sm">${[2, 3, 4, 5].map((m) => `<option value="${m}" ${m === this.waveMult ? 'selected' : ''}>${m} × ATR</option>`).join('')}</select>
        <span class="muted">· giá hiện tại <b>${P(L, s)}</b></span>
        <button class="btn sm ${zzOn ? 'primary' : 'ghost'}" data-act="draw-waves">${U.icon('wave', 13)} ${zzOn ? 'Đang vẽ sóng trên biểu đồ' : 'Vẽ sóng & HT/KC lên biểu đồ'}</button>
      </div>
      <div class="an-grid two">
        <section class="card">
          <h4>${U.icon('wave', 14)} Cấu trúc sóng ZigZag</h4>
          <div class="big-line ${w.sCls}">${w.structure}</div>
          ${w.cur ? `<div class="note">Nhịp hiện tại: <b class="${w.cur.dir === 'up' ? 'up' : 'down'}">${w.cur.dir === 'up' ? 'đang tăng' : 'đang giảm'} ${U.pct(w.cur.pct, 1)}</b> sau ${w.cur.len} phiên kể từ ${w.cur.from ? (w.cur.from.type === 'H' ? 'đỉnh' : 'đáy') + ' ' + P(w.cur.from.price, s) : ''}${w.legNo ? ` · nhịp tăng thứ <b>${w.legNo}</b> kể từ đáy 1 năm (ước tính)` : ''}</div>` : ''}
          <table class="tbl"><thead><tr><th>Điểm</th><th>Ngày</th><th>Giá</th><th>Biên độ</th><th>Dài</th></tr></thead><tbody>${pivRows || '<tr><td colspan="5">Chưa đủ sóng</td></tr>'}</tbody></table>
        </section>
        <section class="card">
          <h4>${U.icon('fib', 14)} Mức Fibonacci</h4>
          <div class="note">${w.fib.mode}</div>
          <table class="tbl"><tbody>
            ${w.fib.retr.map((f) => `<tr><td>Thoái lui ${U.num(f.r * 100, 1)}%</td><td>${P(f.price, s)}</td><td class="${U.cls(f.price - L)}">${dist(f.price, L)}</td></tr>`).join('')}
            ${w.fib.ext.map((f) => `<tr><td>Mục tiêu ${U.num(f.f, 3)} × nhịp trước</td><td>${P(f.price, s)}</td><td class="${U.cls(f.price - L)}">${dist(f.price, L)}</td></tr>`).join('')}
            ${w.fib.invalid ? `<tr><td>Mức vô hiệu cách đếm</td><td>${P(w.fib.invalid, s)}</td><td class="${U.cls(w.fib.invalid - L)}">${dist(w.fib.invalid, L)}</td></tr>` : ''}
          </tbody></table>
        </section>
      </div>
      <section class="card">
        <h4>${U.icon('candle', 14)} Mô hình giá (300 nến gần nhất)</h4>
        ${pats.length ? `<div class="scroll"><table class="tbl"><thead><tr><th>Mô hình</th><th>Trạng thái</th><th>Ngày</th><th>Điểm mua / ngưỡng</th><th>% so giá</th><th>Dừng lỗ</th><th>Mục tiêu</th><th>R:R</th></tr></thead><tbody>
          ${pats.map((p) => `<tr><td class="${p.dir === 'up' ? 'up' : 'down'}">${p.dir === 'up' ? '▲' : '▼'} ${p.name}</td><td>${p.status}</td><td>${U.date(daily[p.i].time)}</td><td>${P(p.entry, s)}</td><td>${dist(L, p.entry)}</td><td>${P(p.stop, s)}</td><td>${P(p.target, s)} <small class="${U.cls(p.target - L)}">${dist(p.target, L)}</small></td><td>${p.rr ? '1:' + U.num(p.rr, 1) : '—'}</td></tr>`).join('')}
        </tbody></table></div>` : '<div class="empty">Không phát hiện mô hình rõ ràng trong 300 nến gần nhất.</div>'}
      </section>
      <div class="an-grid two">
        <section class="card">
          <h4>${U.icon('bars', 14)} Thống kê sóng lịch sử</h4>
          <div class="trio stat">
            <div>P50 sóng tăng<b class="up">${U.pct(w.stats.up.p50, 1)}</b><small>${U.num(w.stats.up.len, 0)} phiên</small></div>
            <div>P75 sóng tăng<b class="up">${U.pct(w.stats.up.p75, 1)}</b><small>${w.stats.up.n} sóng</small></div>
            <div>P90 sóng tăng<b class="up">${U.pct(w.stats.up.p90, 1)}</b><small>hiếm gặp</small></div>
          </div>
          <div class="trio stat">
            <div>P50 sóng giảm<b class="down">${U.pct(w.stats.down.p50, 1)}</b><small>${U.num(w.stats.down.len, 0)} phiên</small></div>
            <div>P75 sóng giảm<b class="down">${U.pct(w.stats.down.p75, 1)}</b><small>${w.stats.down.n} sóng</small></div>
            <div>P90 sóng giảm<b class="down">${U.pct(w.stats.down.p90, 1)}</b><small>sâu nhất</small></div>
          </div>
          <div class="note">Phân phối biên độ các sóng ZigZag trong quá khứ của chính mã này — dùng để ước lượng nhịp hiện tại đã đi được bao xa.</div>
        </section>
        <section class="card">
          <h4>${U.icon('hline', 14)} Hỗ trợ / kháng cự tự động</h4>
          <table class="tbl"><thead><tr><th>Loại</th><th>Giá</th><th>% so giá</th><th>Số lần chạm</th></tr></thead><tbody>
            ${[...w.res.slice().reverse().map((q) => ['Kháng cự', q, 'down']), ...w.sup.map((q) => ['Hỗ trợ', q, 'up'])].map(([t, q, c]) => `<tr><td class="${c}">${t}</td><td>${P(q.price, s)}</td><td class="${U.cls(q.price - L)}">${dist(q.price, L)}</td><td>${q.touches} chạm</td></tr>`).join('') || '<tr><td colspan="4">Không tìm thấy mức nào</td></tr>'}
          </tbody></table>
        </section>
      </div>`;
    }

    /* ---------- Bối cảnh dòng tiền ---------- */
    contextHtml() {
      const { symbol: s, daily, index, foreign } = this.d;
      const x = A.basic(daily); const L = x.last;
      const rel = A.relative(daily, index);
      const risk = A.risk(x);
      const mas = [[20, x.sma20], [50, x.sma50], [100, x.sma100], [200, x.sma200]];
      const aligned = at(x.sma20) > at(x.sma50) && at(x.sma50) > (at(x.sma200) ?? -Infinity);
      const q = TA.mcdxPct(at(x.mcdx.banker), at(x.mcdx.hot));
      const volRatio = at(x.v) / at(x.volMa20);
      const val20 = x.v.slice(-20).reduce((a, v, k) => a + v * x.c[x.n - 20 + k], 0) / 20;
      const f20 = (foreign || []).slice(0, 20).reverse();
      const fSum = f20.reduce((a, f) => a + (f.netVal || 0), 0);
      const fBuyDays = f20.filter((f) => f.netVal > 0).length;
      const obvSlope = TA.slopePct(x.obv.map((v) => v - Math.min(...x.obv.slice(-60)) + 1), 20);
      return `
      <div class="an-grid">
        <section class="card">
          <h4>${U.icon('target', 14)} Sức mạnh giá so với VN-Index</h4>
          ${rel ? `<div class="rs-score"><b class="${rel.score >= 70 ? 'up' : rel.score <= 30 ? 'down' : 'ref'}">${rel.score}</b><span>Điểm RS ước tính (1–99)<br><small>&gt;70: mạnh hơn thị trường · &lt;30: yếu hơn</small></span></div>
          <table class="tbl"><thead><tr><th>Kỳ</th><th>${U.esc(s)}</th><th>VN-Index</th><th>Chênh lệch</th></tr></thead><tbody>
          ${rel.periods.map((p) => `<tr><td>${p.label}</td><td class="${U.cls(p.s)}">${p.s == null ? '—' : U.pct(p.s * 100, 1)}</td><td class="${U.cls(p.i)}">${p.i == null ? '—' : U.pct(p.i * 100, 1)}</td><td class="${U.cls(p.diff)}"><b>${p.diff == null ? '—' : U.pct(p.diff, 1)}</b></td></tr>`).join('')}
          </tbody></table>
          <div class="mini-h">Đường RS (giá ${U.esc(s)} / VN-Index, 6 tháng)</div>${U.sparkline(rel.ratio, { color: rel.ratio[rel.ratio.length - 1] >= rel.ratio[0] ? 'var(--up)' : 'var(--down)' })}`
          : '<div class="empty">Không tải được dữ liệu VN-Index để so sánh.</div>'}
        </section>
        <section class="card">
          <h4>${U.icon('layers', 14)} Vị thế xu hướng & thanh khoản</h4>
          <div class="sub-card">
            ${mas.map(([k, a]) => { const v = at(a); return row(`So với MA${k}:`, v == null ? '—' : `${dist(L, v)} <small>${P(v, s)}</small>`, v == null ? '' : L >= v ? 'up' : 'down'); }).join('')}
            <div class="note">${aligned ? '<b class="up">MA20 &gt; MA50 &gt; MA200</b> — các đường trung bình xếp theo xu hướng tăng.' : 'Các đường trung bình chưa xếp theo xu hướng tăng hoàn chỉnh.'}</div>
          </div>
          <div class="sub-card">
            ${row('KL phiên gần nhất:', U.vol(at(x.v)))}
            ${row('KL trung bình 10 / 20 phiên:', `${U.vol(at(x.volMa10))} / ${U.vol(at(x.volMa20))}`)}
            ${row('KL phiên / TB20:', U.num(volRatio, 2) + '×', volRatio >= 1.5 ? 'up' : volRatio < 0.6 ? 'down' : '')}
            ${row('Giá trị GD TB 20 phiên:', U.bil(val20))}
          </div>
        </section>
        <section class="card">
          <h4>${U.icon('activity', 14)} Dòng tiền & rủi ro</h4>
          <div class="sub-card">
            <div class="mini-h">MCDX — phân bổ dòng tiền (phiên gần nhất)</div>
            <div class="stack-bar"><i class="b" style="width:${q.banker}%"></i><i class="h" style="width:${q.hot}%"></i><i class="r" style="width:${q.retail}%"></i></div>
            <div class="kv2"><span class="down">Cá mập ${U.num(q.banker, 0)}%</span><span style="color:#facc15">Đầu cơ ${U.num(q.hot, 0)}%</span><span class="up">Nhỏ lẻ ${U.num(q.retail, 0)}%</span></div>
            ${row('MFI (14):', U.num(at(x.mfi), 1), at(x.mfi) > 50 ? 'up' : 'down')}
            ${row('Độ dốc OBV 20 phiên:', obvSlope == null ? '—' : (obvSlope > 0 ? 'Tăng (tiền vào)' : 'Giảm (tiền ra)'), obvSlope > 0 ? 'up' : 'down')}
          </div>
          ${f20.length ? `<div class="sub-card"><div class="mini-h">Khối ngoại ${f20.length} phiên: <b class="${U.cls(fSum)}">${U.bil(fSum)}</b> · mua ròng ${fBuyDays}/${f20.length} phiên</div>${U.miniBars(f20.map((f) => f.netVal))}</div>` : ''}
          <div class="sub-card">
            ${row('Biến động ngày (ATR%):', U.num(risk.atrPct, 2) + '%')}
            ${row('Độ biến động năm hoá (60 phiên):', U.num(risk.vol, 1) + '%')}
            ${row('Sụt giảm tối đa 1 năm:', U.pct(risk.mdd, 1), 'down')}
            ${rel && rel.beta != null ? row('Beta so với VN-Index (120 phiên):', U.num(rel.beta, 2)) : ''}
          </div>
        </section>
      </div>`;
    }

    /* ---------- Lịch sử tín hiệu robot ---------- */
    robotsHtml() {
      const { symbol: s } = this.d;
      const bars = this.app.chart.bars; const res = this.app.state.res;
      const fmtT = (i) => (['D', 'W', 'M'].includes(res) ? U.date(bars[i].time) : U.dateTime(bars[i].time));
      const robots = ['tplus', 'robot1', 'robot2'].map((id) => {
        const st = Signals.get(id); const p = (this.app.state.signals || {})[id] || {};
        const rk = { ...Agents.DEFAULT_RISK, ...(this.app.state.risk || {}) };
        const ev = Signals.run(id, bars, p); const bt = Signals.backtest(bars, ev, { fee: rk.feePct, tax: rk.taxPct, minHold: ['D', 'W', 'M'].includes(res) ? rk.minHold : 0 });
        return { id, st, ev, bt };
      });
      const other = ['divmacd', 'divrsi', 'cross'].flatMap((id) => Signals.run(id, bars, (this.app.state.signals || {})[id]).map((e) => ({ ...e, id })));
      other.sort((a, b) => b.i - a.i);
      const all = robots.flatMap((r) => r.ev.map((e) => ({ ...e, id: r.id }))).sort((a, b) => b.i - a.i).slice(0, 15);
      return `
      <div class="note">Kiểm định trên ${bars.length} nến khung <b>${res}</b> đang xem: tín hiệu ở giá đóng cửa, khớp lệnh ở giá mở cửa phiên sau; đã trừ phí ${U.num((this.app.state.risk || Agents.DEFAULT_RISK).feePct, 2)}%/chiều, thuế bán ${U.num((this.app.state.risk || Agents.DEFAULT_RISK).taxPct, 2)}% và nắm giữ tối thiểu T+2 (khung ngày); chưa tính trượt giá. Đổi phí/thuế trong <b>Vốn & rủi ro</b>.</div>
      <div class="an-grid">
        ${robots.map((r) => `
        <section class="card">
          <h4>${U.icon('zap', 14)} ${U.esc(r.st.name)}</h4>
          <div class="note">${U.esc(r.st.desc)}</div>
          <div class="trio stat">
            <div>Số lệnh<b>${r.bt.count}</b></div>
            <div>Tỷ lệ thắng<b class="${r.bt.winRate >= 50 ? 'up' : 'down'}">${r.bt.winRate == null ? '—' : U.num(r.bt.winRate, 0) + '%'}</b></div>
            <div>LN TB/lệnh<b class="${U.cls(r.bt.avg)}">${U.pct(r.bt.avg, 1)}</b></div>
          </div>
          ${row('Tổng lợi nhuận kép:', U.pct(r.bt.total, 1), U.cls(r.bt.total))}
          ${row('Lệnh tốt nhất / xấu nhất:', `${U.pct(r.bt.best, 1)} / ${U.pct(r.bt.worst, 1)}`)}
          ${row('Số nến nắm giữ TB:', U.num(r.bt.avgBars, 1))}
          ${row('Trạng thái hiện tại:', r.bt.current ? `Đang nắm giữ từ ${fmtT(r.bt.current.in)} (${U.pct(r.bt.current.ret, 1)})` : (r.ev.length ? `Đứng ngoài từ ${fmtT(r.ev[r.ev.length - 1].i)}` : 'Chưa có tín hiệu'), r.bt.current ? U.cls(r.bt.current.ret) : '')}
          <button class="btn sm ${(this.app.state.signals || {})[r.id] ? 'primary' : 'ghost'}" data-act="toggle-signal" data-id="${r.id}">${(this.app.state.signals || {})[r.id] ? 'Đang hiện trên biểu đồ' : 'Hiện mũi tên trên biểu đồ'}</button>
        </section>`).join('')}
      </div>
      <div class="an-grid two">
        <section class="card"><h4>Tín hiệu robot gần nhất</h4>
          <table class="tbl"><thead><tr><th>Thời gian</th><th>Robot</th><th>Tín hiệu</th><th>Giá</th><th>Đến nay</th></tr></thead><tbody>
          ${all.map((e) => `<tr><td>${fmtT(e.i)}</td><td>${Signals.get(e.id).short}</td><td class="${e.type === 'buy' ? 'up' : 'down'}">${e.type === 'buy' ? 'MUA' : 'BÁN'}</td><td>${P(bars[e.i].close, s)}</td><td class="${U.cls(bars[bars.length - 1].close - bars[e.i].close)}">${U.pct((bars[bars.length - 1].close / bars[e.i].close - 1) * 100, 1)}</td></tr>`).join('') || '<tr><td colspan="5">Chưa có tín hiệu</td></tr>'}
          </tbody></table></section>
        <section class="card"><h4>Phân kỳ & giao cắt MA gần nhất</h4>
          <table class="tbl"><thead><tr><th>Thời gian</th><th>Loại</th><th>Giá</th></tr></thead><tbody>
          ${other.slice(0, 12).map((e) => `<tr><td>${fmtT(e.i)}</td><td class="${e.type === 'bull' ? 'up' : 'down'}">${U.esc(e.label)}</td><td>${P(bars[e.i].close, s)}</td></tr>`).join('') || '<tr><td colspan="3">Không có</td></tr>'}
          </tbody></table></section>
      </div>`;
    }

    /* ---------- Bộ lọc tín hiệu (quét nhiều mã) ---------- */
    scanHtml() {
      const u = U.store.get('scanUniverse', 'VN30');
      const custom = U.store.get('scanCustom', '');
      const onlyBuy = U.store.get('scanOnlyBuy', false);
      let rows = this.scanRows || [];
      if (onlyBuy) rows = rows.filter((r) => r.recentBuy);
      const k = this.scanSort.k, dir = this.scanSort.dir;
      rows = [...rows].sort((a, b) => ((a[k] ?? -1e18) > (b[k] ?? -1e18) ? 1 : -1) * dir);
      const th = (key, label) => `<th data-sort="${key}" class="${k === key ? 'sorted' : ''}">${label}${k === key ? (dir > 0 ? ' ↑' : ' ↓') : ''}</th>`;
      const sig = (st) => (!st ? '<span class="muted">—</span>' : `<span class="pill ${st.type === 'buy' ? 'up' : 'down'}">${st.type === 'buy' ? 'MUA' : 'BÁN'} ${st.ago}p</span>`);
      return `
      <div class="toolbar-line">
        <label>Rổ mã:</label>
        <select class="input sm" data-scan-universe>
          <option value="VN30" ${u === 'VN30' ? 'selected' : ''}>VN30</option>
          <option value="WATCH" ${u === 'WATCH' ? 'selected' : ''}>Danh mục theo dõi</option>
          <option value="CUSTOM" ${u === 'CUSTOM' ? 'selected' : ''}>Tự nhập danh sách</option>
        </select>
        ${u === 'CUSTOM' ? `<input class="input sm wide" data-scan-custom placeholder="VD: HPG, FPT, SSI, MWG" value="${U.esc(custom)}">` : ''}
        <label class="check"><input type="checkbox" data-scan-onlybuy ${onlyBuy ? 'checked' : ''}> Chỉ mã có tín hiệu MUA ≤ 5 phiên</label>
        <button class="btn sm primary" data-act="scan">${U.icon('refresh', 13)} ${this.scanning ? 'Đang quét…' : 'Quét ngay'}</button>
        <span class="muted scan-progress">${this.scanMsg || ''}</span>
      </div>
      ${this.scanRows ? `${this.scanSummary()}<div class="scroll"><table class="tbl scan"><thead><tr>
        ${th('sym', 'Mã')}${th('price', 'Giá')}${th('pct', '%')}${th('hzS', 'NH')}${th('hzM', 'TH')}${th('hzL', 'DH')}${th('weight', 'Tỷ trọng TH')}${th('score', 'Điểm KT')}${th('rsi', 'RSI')}${th('t', 'Robot T+')}${th('r1', 'R1')}${th('r2', 'R2')}${th('rs', 'RS')}${th('volRatio', 'KL/TB20')}${th('pattern', 'Mô hình')}${th('stop', 'Cắt lỗ TH')}${th('target', 'Mục tiêu TH')}
      </tr></thead><tbody>
      ${rows.map((r) => `<tr data-open="${r.sym}" title="Mở biểu đồ ${r.sym}">
        <td><b>${r.sym}</b></td><td>${P(r.price, r.sym)}</td><td class="${U.cls(r.pct)}">${U.pct(r.pct)}</td>
        ${['S', 'M', 'L'].map((k) => { const h = r['h' + k]; return `<td>${h ? `<span class="pill ${h.cls}" title="${h.action}">${h.score100} ${h.short}</span>` : '—'}</td>`; }).join('')}
        <td class="${r.weightAdj > 0 && !DataAPI.demo ? 'up' : 'muted'}"><b>${DataAPI.demo ? 'khoá' : r.weightAdj > 0 ? U.num(r.weightAdj, 1) + '%' : '—'}</b>${r.shares ? `<small> ${U.num(r.shares)} cp</small>` : r.note ? `<small> ${r.note}</small>` : ''}</td>
        <td><span class="pill ${r.score >= 6 ? 'up' : r.score <= 3 ? 'down' : 'ref'}">${r.score}/10</span></td>
        <td class="${r.rsi > 70 ? 'down' : r.rsi < 30 ? 'up' : ''}">${U.num(r.rsi, 0)}</td>
        <td>${sig(r.tState)}</td><td>${sig(r.r1State)}</td><td>${sig(r.r2State)}</td>
        <td class="${r.rs >= 70 ? 'up' : r.rs <= 30 ? 'down' : ''}">${r.rs ?? '—'}</td>
        <td class="${r.volRatio >= 1.5 ? 'up' : ''}">${U.num(r.volRatio, 2)}×</td>
        <td class="${r.patternDir === 'up' ? 'up' : r.patternDir === 'down' ? 'down' : 'muted'}">${U.esc(r.patternName || '—')}</td>
        <td>${P(r.stop, r.sym)}</td><td>${P(r.target, r.sym)}</td></tr>`).join('') || '<tr><td colspan="13">Không có mã nào thoả điều kiện</td></tr>'}
      </tbody></table></div>
      <div class="note">NH/TH/DH: điểm đồng thuận 0–100 của Hội đồng Agent. Tỷ trọng TH: tỷ trọng gợi ý theo rủi ro cho kỳ hạn trung hạn (đã co lại nếu tổng vượt 100% vốn). Cắt lỗ / mục tiêu theo kế hoạch trung hạn. Bấm tiêu đề cột để sắp xếp, bấm 1 dòng để mở biểu đồ.</div>`
      : '<div class="empty">Chọn rổ mã rồi bấm <b>Quét ngay</b> để tìm tín hiệu robot, mô hình giá và điểm kỹ thuật cho từng mã.</div>'}`;
    }

    scanSummary() {
      if (DataAPI.demo) return '<div class="note"><b class="ref">Đã khoá phân bổ vốn</b>: đang dùng dữ liệu mẫu, không phải giá thật.</div>';
      const rows = (this.scanRows || []).filter((r) => r.weightAdj > 0).sort((a, b) => b.weightAdj - a.weightAdj);
      if (!rows.length) return '<div class="note">Chưa có mã nào đủ điều kiện mua ở kỳ hạn trung hạn — ưu tiên giữ tiền mặt.</div>';
      const used = rows.reduce((a, r) => a + r.weightAdj, 0); const cap = (this.app.state.risk || Agents.DEFAULT_RISK).capital;
      return `<div class="alloc"><div class="mini-h">Phân bổ vốn gợi ý (trung hạn) · vốn ${U.num(cap / 1e6)} triệu</div>
        <div class="alloc-bar">${rows.map((r, k) => `<i style="width:${r.weightAdj}%;background:hsl(${(k * 47) % 360} 70% 50%)" title="${r.sym} ${U.num(r.weightAdj, 1)}%"><span>${r.weightAdj >= 4 ? r.sym : ''}</span></i>`).join('')}<i class="cash" style="width:${Math.max(0, 100 - used)}%" title="Tiền mặt"><span>Tiền ${U.num(100 - used, 0)}%</span></i></div>
        <div class="note">Chọn tối đa ${this.scanTotal ? this.scanTotal.max : 8} mã có điểm trung hạn cao nhất (đổi trong Vốn & rủi ro): ${rows.length} mã, tổng ${U.num(used, 1)}% vốn${this.scanTotal && this.scanTotal.scaled ? ` (đã co từ ${U.num(this.scanTotal.raw, 0)}% để không vượt 100%)` : ''}; phần còn lại giữ tiền mặt.</div></div>`;
    }

    async runScan() {
      if (this.scanning) return;
      const u = U.store.get('scanUniverse', 'VN30');
      let syms = u === 'VN30' ? await DataAPI.indexMembers('VN30') : u === 'WATCH' ? this.app.state.watchlist : String(U.store.get('scanCustom', '')).toUpperCase().split(/[\s,;]+/).filter(Boolean);
      syms = [...new Set(syms)].slice(0, 120);
      if (!syms.length) { U.toast('Danh sách mã trống', 'warn'); return; }
      this.scanning = true; this.scanRows = []; this.scanMsg = `0/${syms.length}`; this.render();
      const from = Math.floor(Date.now() / 1000) - 600 * 86400;
      let idx = null; try { idx = await DataAPI.candles('VNINDEX', 'D', { from, ttl: 300 }); } catch (e) { /* */ }
      let done = 0;
      const work = async (sym) => {
        try {
          const [bars, pe, pb] = await Promise.all([DataAPI.candles(sym, 'D', { from, ttl: 120 }),
            DataAPI.ratioHistory(sym, 'PRICE_TO_EARNINGS').catch(() => []), DataAPI.ratioHistory(sym, 'PRICE_TO_BOOK').catch(() => [])]);
          if (bars.length >= 60) this.scanRows.push(this.scanOne(sym, bars, idx, pe, pb));
        } catch (e) { console.warn('scan', sym, e); }
        done++; this.scanMsg = `${done}/${syms.length}`;
        const pe = U.$('.scan-progress', this.root); if (pe) pe.textContent = this.scanMsg;
      };
      const q = [...syms];
      await Promise.all(Array.from({ length: 4 }, async () => { while (q.length) await work(q.shift()); }));
      // Phân bổ: chỉ chọn N mã có điểm trung hạn cao nhất, co tỷ trọng nếu tổng > 100%, làm tròn lô 100 CP
      const rk = { ...Agents.DEFAULT_RISK, ...(this.app.state.risk || {}) };
      const picks = this.scanRows.filter((r) => r.weight > 0).sort((a, b) => b.hzM - a.hzM).slice(0, rk.maxPositions);
      const tot = picks.reduce((a, r) => a + r.weight, 0); const k = tot > 100 ? 100 / tot : 1;
      this.scanRows.forEach((r) => {
        const on = picks.includes(r);
        r.shares = on ? Math.floor((rk.capital * r.weight * k / 100) / r.price / 100) * 100 : 0;
        r.weightAdj = r.shares ? (r.shares * r.price / rk.capital) * 100 : 0;
        r.note = r.weight > 0 && !on ? `ngoài top ${rk.maxPositions}` : on && !r.shares ? '< 1 lô' : '';
      });
      this.scanTotal = { raw: tot, scaled: k < 1, n: picks.length, max: rk.maxPositions };
      this.scanning = false; this.scanMsg = `Xong ${this.scanRows.length} mã · ${U.hhmm(Date.now() / 1000 + 7 * 3600)}`;
      this.render();
    }

    scanOne(sym, bars, idx, pe, pb) {
      const x = A.basic(bars); const n = bars.length; const L = x.last;
      const st = (id) => { const ev = Signals.run(id, bars, (this.app.state.signals || {})[id]); const e = ev[ev.length - 1]; return e ? { type: e.type, ago: n - 1 - e.i } : null; };
      const t = st('tplus'), r1 = st('robot1'), r2 = st('robot2');
      const pats = A.patterns(bars, x).filter((p) => !p.info);
      const p0 = pats[0];
      const rel = A.relative(bars, idx);
      const atr = at(x.atr) || L * 0.02;
      const dec = Agents.decide(bars, { index: idx, pe, pb, light: true, risk: this.app.state.risk, tuned: Optimizer.get(), symbol: sym });
      const H = (k) => { const h = dec && dec.horizons[k]; return h ? { score100: h.score100, action: h.action, cls: h.cls, short: ({ 'MUA MẠNH': 'MUA+', 'MUA': 'MUA', 'THEO DÕI': 'T.DÕI', 'GIẢM TỶ TRỌNG': 'GIẢM', 'BÁN': 'BÁN' })[h.action] || h.action } : null; };
      const hm = dec && dec.horizons.medium;
      return {
        hS: H('short'), hM: H('medium'), hL: H('long'), hzS: H('short') ? H('short').score100 : -1, hzM: hm ? hm.score100 : -1, hzL: H('long') ? H('long').score100 : -1,
        weight: hm && hm.size ? hm.size.weight : 0, weightAdj: hm && hm.size ? hm.size.weight : 0, shares: hm && hm.size ? hm.size.shares : 0,
        stopTH: hm ? hm.plan.stop : null, targetTH: hm ? hm.plan.t1 : null,
        sym, price: L, pct: (L / x.prev - 1) * 100, score: A.score(x).score, rsi: at(x.rsi),
        tState: t, r1State: r1, r2State: r2, t: t ? (t.type === 'buy' ? 1000 - t.ago : -1000 + t.ago) : -2000,
        r1: r1 ? (r1.type === 'buy' ? 1000 - r1.ago : -1000 + r1.ago) : -2000, r2: r2 ? (r2.type === 'buy' ? 1000 - r2.ago : -1000 + r2.ago) : -2000,
        recentBuy: [t, r1, r2].some((z) => z && z.type === 'buy' && z.ago <= 5),
        rs: rel ? rel.score : null, volRatio: at(x.v) / at(x.volMa20),
        pattern: p0 ? (p0.dir === 'up' ? 1 : -1) : 0, patternName: p0 ? p0.name : '', patternDir: p0 ? p0.dir : '',
        stop: hm ? hm.plan.stop : L - 2 * atr, target: hm ? hm.plan.t1 : (p0 && p0.dir === 'up' && p0.target > L ? p0.target : L + 3 * atr),
      };
    }

    onClick(e) {
      if (e.target.closest('[data-rv]')) { ReviewUI.onClick(this.app, e); return; }
      if (SetupsUI.onClick(this.app, e) || FAUI.onClick(this.app, e)) return;
      if (this.tab === 'picks' && PicksUI.onClick(this.app, e)) return;
      if (this.tab === 'paper' && PaperUI.onClick(this.app, e)) return;
      if (this.tab === 'alerts' && Notify.onClick(this.app, e)) return;
      const sortTh = e.target.closest('[data-sort]');
      if (sortTh) { const k = sortTh.dataset.sort; this.scanSort = { k, dir: this.scanSort.k === k ? -this.scanSort.dir : -1 }; this.render(); return; }
      const wd = e.target.closest('[data-act="watch-del"]'); if (wd && this.tab === 'board') { e.stopPropagation(); const st = this.app.state; st.watchlist = st.watchlist.filter((x) => x !== wd.dataset.sym); this.app.saveState(); this.render(); if (this.app.renderTape) this.app.renderTape(); return; }
      const tr = e.target.closest('[data-open]'); if (tr) { this.app.openSymbol(tr.dataset.open); window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
      const pv = e.target.closest('[data-pivot]'); if (pv) { this.pivotKind = pv.dataset.pivot; this.render(); return; }
      const b = e.target.closest('[data-act]'); if (!b) return;
      if (b.dataset.act === 'scan') this.runScan();
      if (b.dataset.act === 'council-draw') { this.app.setPlanHorizon(b.dataset.hz); }
      if (b.dataset.act === 'draw-waves') { this.app.toggleIndicator('zigzag', { mult: this.waveMult, levels: 3 }); this.render(); }
      if (b.dataset.act === 'toggle-signal') { this.app.toggleSignal(b.dataset.id); this.render(); }
    }
    onChange(e) {
      const t = e.target;
      if (PicksUI.onChange(this.app, e) || PaperUI.onChange(this.app, e) || Notify.onChange(this.app, e) || SetupsUI.onChange(this.app, e)) return;
      if (t.matches('[data-rv-scope]')) U.store.set('reviewScope', t.value);
      if (t.matches('[data-wave-mult]')) { this.waveMult = +t.value; this.render(); }
      if (t.matches('[data-scan-universe]')) { U.store.set('scanUniverse', t.value); this.render(); }
      if (t.matches('[data-scan-custom]')) U.store.set('scanCustom', t.value);
      if (t.matches('[data-scan-onlybuy]')) { U.store.set('scanOnlyBuy', t.checked); this.render(); }
    }
  }

  window.Panels = Panels;
})();
