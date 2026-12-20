/* =====================================================================
 * GIAO DIỆN ĐIỆN THOẠI  (mobile.html)
 * ---------------------------------------------------------------------
 * Dùng chung "bộ máy" với bản máy tính: nguồn dữ liệu (data.js), chỉ báo,
 * Hội đồng Agent (agents.js), tối ưu (optimizer.js), sổ khuyến nghị (journal.js),
 * biểu đồ (chart.js). Chỉ phần giao diện là riêng.
 *
 * 5 màn hình ở thanh dưới: Quyết định · Biểu đồ · Danh mục · Rà soát · Cài đặt.
 * Thời gian thực: trong giờ giao dịch hỏi giá mỗi N giây (mặc định 10, chỉnh 5–60
 * trong Cài đặt), cập nhật ngay khi mở lại ứng dụng / có mạng lại; ngoài giờ 5 phút/lần.
 * Lưu trong trình duyệt: 'mstate' (riêng điện thoại); 'state' (danh mục, vốn & rủi ro,
 * cảnh báo — dùng chung nếu mở cùng trình duyệt), 'tuned', 'journal'.
 * ===================================================================== */
(function () {
  const CFG = window.APP_CONFIG;
  const SHARED = ['watchlist', 'risk', 'alerts'];
  const VIEWS = [['decide', 'Quyết định', 'target'], ['chart', 'Biểu đồ', 'candle'], ['market', 'Thị trường', 'star'], ['account', 'Tài khoản', 'wallet'], ['more', 'Thêm', 'more']];
  const SUBS = { market: [['picks', 'Đề xuất mua'], ['watch', 'Theo dõi']], more: [['analysis', 'Phân tích'], ['alerts', 'Cảnh báo'], ['review', 'Rà soát'], ['settings', 'Cài đặt']] };
  const PARENT = { picks: 'market', watch: 'market', analysis: 'more', alerts: 'more', review: 'more', settings: 'more' };
  const MRES = [['5', '5p'], ['15', '15p'], ['60', '1 giờ'], ['D', 'Ngày'], ['W', 'Tuần']];
  const RLABEL = { '1n': '1 ngày', '5n': '5 ngày', '1t': '1 th', '3t': '3 th', '6t': '6 th', '1y': '1 năm', '5y': '5 năm', all: 'Tất cả' };
  const rangesFor = (res) => (['5', '15', '60'].includes(res) ? ['1n', '5n', '1t', 'all'] : res === 'W' ? ['1y', '5y', 'all'] : ['1t', '3t', '6t', '1y', '5y']);
  const MIND = [['ma', 'MA'], ['bb', 'Bollinger'], ['vol', 'Khối lượng'], ['consensus', 'Đồng thuận'], ['mcdx', 'Dòng tiền'], ['macd', 'MACD'], ['rsi', 'RSI'], ['zigzag', 'Sóng']];
  const BAND = { HOSE: 0.07, HNX: 0.1, UPCOM: 0.15 };
  const ISO = (t) => new Date(t * 1000).toISOString().slice(0, 10);
  const hms = (ms) => { const d = new Date(ms + 7 * 3600e3); return [d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds()].map((x) => String(x).padStart(2, '0')).join(':'); };

  const newInd = (id, params) => ({ uid: U.uid(), id, params: U.clone(params || IndicatorRegistry.get(id).defaults) });
  const defaultState = () => {
    const sh = U.store.get('state', null) || {};
    const sym = sh.symbol || CFG.defaultSymbol;
    return {
      symbol: sym, recent: [sym, ...(sh.watchlist || CFG.watchlist).filter((s) => s !== sym)].slice(0, 6), res: 'D', range: '6t', chartType: 'candle',
      plan: sh.plan && sh.plan !== 'none' ? sh.plan : 'medium', consMarks: true, theme: sh.theme || 'dark', view: 'decide', refresh: 10, sub: { market: 'picks', more: 'alerts' },
      scalePct: false, scaleLog: false, scaleAuto: true, sigV: 1,
      signals: Object.fromEntries((CFG.defaultSignals || ['tplus']).map((id) => [id, U.clone(Signals.get(id).params)])),
      indicators: [newInd('ma', { lines: [{ type: 'SMA', period: 20, color: '#f59e0b' }, { type: 'SMA', period: 50, color: '#38bdf8' }] }), newInd('vol'), newInd('consensus')],
    };
  };
  function loadState() {
    const sh = U.store.get('state', null) || {};
    const ms = U.store.get('mstate', null) || {};
    const st = { ...defaultState(), ...ms };
    st.indicators = (st.indicators || []).filter((x) => IndicatorRegistry.get(x.id));
    if (!ms.sigV) { st.sigV = 1; st.signals = { ...(st.signals || {}), tplus: U.clone(Signals.get('tplus').params) }; }
    st.signals = Object.fromEntries(Object.entries(st.signals || {}).filter(([id]) => Signals.get(id)));
    st.watchlist = Array.isArray(sh.watchlist) ? sh.watchlist : [...CFG.watchlist];
    st.risk = { ...Agents.DEFAULT_RISK, ...(sh.risk || {}) };
    st.alerts = { on: true, sound: true, notify: false, watch: true, ...(sh.alerts || {}) };
    return st;
  }

  /* ------------- Biểu đồ nhỏ (SVG) giá 90 phiên + vùng mua, cắt lỗ, mục tiêu ------------- */
  function miniChart(bars, h, sym) {
    const B = bars.slice(-90); const N = B.length; if (N < 10) return '';
    const W = 360, H = 176, R = 66, T = 8, BOT = 18;
    let lo = Math.min(...B.map((b) => b.low)), hi = Math.max(...B.map((b) => b.high));
    const p = h && h.plan; const span0 = hi - lo;
    const lv = p ? [['t2', p.t2], ['t1', p.t1], ['buyHigh', p.buyHigh], ['buyLow', p.buyLow], ['stop', p.stop]].filter(([, v]) => v != null && isFinite(v) && v > lo - span0 * 0.6 && v < hi + span0 * 0.6) : [];
    lv.forEach(([, v]) => { lo = Math.min(lo, v); hi = Math.max(hi, v); });
    const pad = (hi - lo) * 0.05 || 1; lo -= pad; hi += pad;
    const x = (i) => (i / (N - 1)) * (W - R - 6);
    const y = (v) => T + (1 - (v - lo) / (hi - lo)) * (H - T - BOT);
    const pts = B.map((b, i) => `${x(i).toFixed(1)},${y(b.close).toFixed(1)}`).join(' ');
    const last = B[N - 1]; const up = last.close >= B[0].close;
    const col = up ? 'var(--up)' : 'var(--down)';
    const P = (v) => U.price(v, sym);
    const g = [];
    if (p && p.buyLow && p.buyHigh) g.push(`<rect x="0" y="${y(p.buyHigh).toFixed(1)}" width="${W - R}" height="${Math.max(2, y(p.buyLow) - y(p.buyHigh)).toFixed(1)}" fill="rgba(34,211,238,.13)" stroke="rgba(34,211,238,.45)" stroke-dasharray="3 3"/>`);
    const hl = (v, c, dash) => `<line x1="0" x2="${W - R}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" stroke="${c}" stroke-width="1.2" stroke-dasharray="${dash}"/>`;
    // nhãn bên phải, tránh chồng nhau
    const labels = [];
    for (const [k, v] of lv) {
      if (k === 'buyHigh') continue;
      const txt = k === 't2' ? `MT2 ${P(v)}` : k === 't1' ? `MT1 ${P(v)}` : k === 'stop' ? `CL ${P(v)}` : `Mua ${P(v)}`;
      const c = k === 'stop' ? 'var(--down)' : k.startsWith('t') ? 'var(--up)' : 'var(--accent2)';
      if (k === 'stop') g.push(hl(v, c, '5 3')); else if (k.startsWith('t')) g.push(hl(v, c, k === 't2' ? '1 3' : '5 3'));
      labels.push({ y: y(k === 'buyLow' ? (p.buyLow + p.buyHigh) / 2 : v), txt, c });
    }
    labels.push({ y: y(last.close), txt: P(last.close), c: col, bold: true });
    labels.sort((a, b) => a.y - b.y);
    for (let i = 1; i < labels.length; i++) if (labels[i].y - labels[i - 1].y < 12) labels[i].y = labels[i - 1].y + 12;
    const over = labels.length ? labels[labels.length - 1].y - (H - BOT + 2) : 0;
    if (over > 0) labels.forEach((l) => { l.y -= over; });
    return `<svg class="m-mini-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Giá ${N} phiên gần nhất và kế hoạch giao dịch">
      <defs><linearGradient id="mg" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${up ? '#00c060' : '#ef4444'}" stop-opacity=".28"/><stop offset="1" stop-color="${up ? '#00c060' : '#ef4444'}" stop-opacity="0"/></linearGradient></defs>
      ${g.join('')}
      <polygon points="0,${H - BOT} ${pts} ${x(N - 1).toFixed(1)},${H - BOT}" fill="url(#mg)"/>
      <polyline points="${pts}" fill="none" stroke="${col}" stroke-width="1.8" stroke-linejoin="round"/>
      <circle cx="${x(N - 1).toFixed(1)}" cy="${y(last.close).toFixed(1)}" r="3.2" fill="${col}"/>
      ${labels.map((l) => `<text x="${W - R + 4}" y="${(l.y + 3.5).toFixed(1)}" fill="${l.c}" font-size="10.5" ${l.bold ? 'font-weight="700"' : ''}>${l.txt}</text>`).join('')}
      <text x="0" y="${H - 4}" class="m-mini-ax">${U.dateShort(B[0].time)}</text><text x="${W - R - 6}" y="${H - 4}" text-anchor="end" class="m-mini-ax">${U.dateShort(last.time)}</text>
    </svg>`;
  }

  const M = {
    state: null, extra: null, decision: null, token: 0, quotes: {}, wlBars: {}, wlDec: {}, view: 'decide',
    // màn (hoặc màn con) đang hiển thị?
    on(name) { if (PARENT[name]) return this.view === PARENT[name] && (this.state.sub || {})[PARENT[name]] === name; return this.view === name; },
    chartMinMain: 230,
    chartBase() { return Math.max(330, Math.min(640, window.innerHeight - 270)); },

    /* ============================ KHỞI ĐỘNG ============================ */
    init() {
      this.state = loadState();
      document.documentElement.dataset.theme = this.state.theme;
      U.$('#mName').textContent = CFG.appName;
      document.title = CFG.appName + ' — điện thoại';
      this.chart = new ChartManager(U.$('#chartRoot'), this);
      this.buildNav(); this.bindSearch(); this.bindViews(); this.renderRecent();
      DataAPI.onStatus((demo) => {
        U.$('#mDemo').classList.toggle('hidden', !demo);
        U.$$('.demo-flag').forEach((e) => e.classList.toggle('hidden', !demo));
        if (!demo && this.decisionLocked) this.recomputeDecision();
        this.renderLive();
      });
      DataAPI.loadAllStocks();
      this.show(this.state.view || 'decide', true);
      this.loadSymbol();
      this.startPolling();
      document.addEventListener('visibilitychange', () => { if (!document.hidden) this.poll(true); });
      window.addEventListener('online', () => this.poll(true));
      setInterval(() => this.renderLive(), 1000);
      setTimeout(() => this.monitorWatchlist(), 5000);
      setInterval(() => { if (U.isTradingTime() && !document.hidden) this.monitorWatchlist(); }, 60000);
      U.$('#mBell').onclick = () => { this.state.sub.more = 'alerts'; this.show('more'); };
      // iPhone mở bằng Safari (chưa cài): hiện hướng dẫn "Thêm vào màn hình chính"
      const ios = /iPhone|iPad|iPod/i.test(navigator.userAgent); const standalone = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
      if (ios && !standalone && !U.store.get('installHidden', false)) U.$('#mInstall').classList.remove('hidden');
      document.body.classList.toggle('standalone', !!standalone);
      // service worker: mở nhanh, hiện thông báo hệ thống (cần HTTPS)
      if ('serviceWorker' in navigator && window.isSecureContext && /^https?:$/.test(location.protocol)) navigator.serviceWorker.register('sw.js').catch(() => {});
      Notify.badge();
      setTimeout(() => this.paperTick(true), 7000);
      if (window.Sync) Sync.onChange = (keys) => this.onSync(keys);
    },
    async paperTick(force) {
      if (DataAPI.demo || this._paperBusy) return;
      if (!force && !U.isTradingTime() && Date.now() - (this._paperAt || 0) < 60e3) return;
      this._paperBusy = true; this._paperAt = Date.now();
      try {
        if (!TD.days.length || force) TD.set(await MD.daily('VNINDEX', { minFresh: 30 }));
        Paper.ensureDefaults(); SetupsUI.auto(this); PicksUI.auto(this);
        await Notify.refreshHeld(); await Notify.refreshDecisions(this);
        Notify.paperEvents(this, await Paper.tick(this, { force }));
        Notify.checkHoldings(this); Notify.reminders(this);
        this.renderAccount();
      } catch (e) { console.warn('paperTick', e); } finally { this._paperBusy = false; }
    },
    onSync(keys) {
      if (keys.includes('state')) { const s = U.store.get('state', {}); ['watchlist', 'risk', 'alerts'].forEach((k) => { if (s[k]) this.state[k] = s[k]; }); }
      if (keys.includes('tuned')) this.recomputeDecision();
      this.render();
      Notify.badge();
    },
    // Phân tích chuyên sâu như bản máy tính: bộ lọc tín hiệu nhiều mã, tổng quan kỹ thuật, sóng & mô hình,
    // bối cảnh dòng tiền, lịch sử robot, cơ bản & chuyên gia, Hội đồng Agent (dùng lại js/panels.js)
    renderAnalysis() {
      if (!this.on('analysis')) return;
      if (!this.apanels) this.apanels = new Panels(U.$('#vAnalysis'), this, { tabs: ['scan', 'mtf', 'overview', 'wave', 'context', 'robots', 'fa', 'council'], tabKey: 'mPanelTab', stop: true });
      if (this.extra) this.apanels.d = this.extra;
      const y = window.scrollY; this.apanels.render(); window.scrollTo(0, y);
    },
    renderAccount() { if (this.on('account')) { const y = window.scrollY; U.$('#vAccount').innerHTML = PaperUI.html(this, true); window.scrollTo(0, y); } },
    renderPaper() { this.renderAccount(); },
    renderPicks() { if (this.on('picks')) { const y = window.scrollY; U.$('#vPicks').innerHTML = PicksUI.html(this, true); window.scrollTo(0, y); } },
    renderAlerts() { Notify.badge(); if (this.on('alerts')) { const y = window.scrollY; U.$('#vAlerts').innerHTML = Notify.html(this, true); window.scrollTo(0, y); } },
    paperFromDecision(hz) {
      const d = this.decision; const h = d && d.horizons[hz]; if (!h) return;
      PaperUI.orderDialog(this, { sym: this.state.symbol, side: 'buy', hz, plan: h.plan, weight: h.size ? h.size.weight : null, source: `Hội đồng Agent ${h.abbr} ${h.action}` });
    },

    saveState() {
      const m = { ...this.state }; SHARED.forEach((k) => delete m[k]); U.store.set('mstate', m);
      const sh = U.store.get('state', null) || { v: 1 };
      if (sh.v === 1) { SHARED.forEach((k) => { sh[k] = this.state[k]; }); U.store.set('state', sh); }
    },
    saveIndicators() { this.saveState(); },

    /* ============================ ĐIỀU HƯỚNG ============================ */
    buildNav() {
      U.$('#mNav').innerHTML = VIEWS.map(([k, l, ic]) => `<button data-v="${k}" aria-label="${l}">${U.icon(ic, 21)}<span>${l}</span></button>`).join('');
      U.$('#mNav').onclick = (e) => { const b = e.target.closest('[data-v]'); if (b) this.show(b.dataset.v); };
    },
    show(v, silent) {
      if (PARENT[v]) { this.state.sub = { ...(this.state.sub || {}), [PARENT[v]]: v }; v = PARENT[v]; }
      if (!VIEWS.some((x) => x[0] === v)) v = 'decide';
      this.view = v; this.state.view = v; if (!silent) this.saveState();
      document.body.dataset.view = v;
      U.$$('#mNav [data-v]').forEach((b) => b.classList.toggle('on', b.dataset.v === v));
      U.$$('.m-view').forEach((el) => el.classList.toggle('hidden', el.dataset.view !== v));
      this.render(v);
      if (v === 'chart') setTimeout(() => { this.chart.layout(); this.chart.setRange(this.state.range, true); this.chart.drawings.resize(); }, 40);
      if (this.on('watch')) this.refreshWatch();
      if (this.on('alerts') && window.Sync && Sync.on && !Notify.cfg) Notify.loadCfg().then(() => this.renderAlerts());
      window.scrollTo({ top: 0 });
    },
    render(v = this.view) {
      // thanh chọn màn con (Thị trường, Thêm)
      for (const [p, list] of Object.entries(SUBS)) {
        const cur = (this.state.sub || {})[p] || list[0][0];
        U.$(`.m-sub[data-sub="${p}"]`).innerHTML = list.map(([k, l]) => `<button data-subv="${k}" class="${cur === k ? 'on' : ''}">${l}${k === 'alerts' ? ' <span class="hidden" data-alert-badge></span>' : ''}</button>`).join('');
        U.$$(`[data-view="${p}"] [data-subview]`).forEach((el) => el.classList.toggle('hidden', el.dataset.subview !== cur));
      }
      Notify.badge();
      if (v === 'decide') this.renderDecide();
      else if (v === 'chart') this.renderChartCtl();
      else if (v === 'account') this.renderAccount();
      else if (this.on('picks')) this.renderPicks();
      else if (this.on('watch')) this.renderWatch();
      else if (this.on('analysis')) this.renderAnalysis();
      else if (this.on('alerts')) this.renderAlerts();
      else if (this.on('review')) this.renderReview();
      else if (this.on('settings')) this.renderSettings();
    },

    bindSearch() {
      const inp = U.$('#mSearch'), box = U.$('#mSuggest');
      const show = async () => {
        const q = inp.value.trim(); if (!q) { box.classList.add('hidden'); return; }
        const items = (await DataAPI.search(q)).slice(0, 12);
        box.innerHTML = items.map((x) => `<div class="sg" data-sym="${U.esc(x.s)}"><b>${U.esc(x.s)}</b><span>${U.esc(x.n || '')}</span><small>${U.esc(x.e || '')}</small></div>`).join('')
          || `<div class="sg" data-sym="${U.esc(q.toUpperCase())}"><b>${U.esc(q.toUpperCase())}</b><span>Mở mã này</span></div>`;
        box.classList.remove('hidden');
      };
      const pick = (s) => { inp.value = ''; box.classList.add('hidden'); inp.blur(); this.openSymbol(s); };
      inp.addEventListener('input', U.debounce(show, 150));
      inp.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter') return;
        const f = !box.classList.contains('hidden') && U.$('[data-sym]', box);
        pick(f ? f.dataset.sym : inp.value.trim().toUpperCase());
      });
      inp.addEventListener('blur', () => setTimeout(() => box.classList.add('hidden'), 300));
      box.addEventListener('click', (e) => { const d = e.target.closest('[data-sym]'); if (d) pick(d.dataset.sym); });
    },

    bindViews() {
      const main = U.$('#mMain');
      // Vuốt trái/phải trên màn Quyết định: chuyển mã theo thứ tự danh mục theo dõi (như FireAnt)
      const dv = U.$('#vDecide'); let t0 = null;
      dv.addEventListener('touchstart', (e) => { const t = e.touches[0]; t0 = e.touches.length === 1 && !e.target.closest('.scroll, input, select, textarea, .m-mini, svg') ? { x: t.clientX, y: t.clientY, at: Date.now() } : null; }, { passive: true });
      dv.addEventListener('touchend', (e) => {
        if (!t0) return; const t = e.changedTouches[0]; const dx = t.clientX - t0.x, dy = t.clientY - t0.y; const fast = Date.now() - t0.at < 700; t0 = null;
        if (!fast || Math.abs(dx) < 70 || Math.abs(dx) < 2 * Math.abs(dy)) return;
        const list = (this.state.watchlist || []).length ? this.state.watchlist : this.state.recent || []; if (list.length < 2) return;
        const i = list.indexOf(this.state.symbol); const j = i < 0 ? 0 : (i + (dx < 0 ? 1 : -1) + list.length) % list.length;
        this.openSymbol(list[j], 'decide'); U.toast(`${list[j]} · ${j + 1}/${list.length}`, 'ok', 900);
      }, { passive: true });
      main.addEventListener('click', (e) => {
        const sv = e.target.closest('[data-subv]'); if (sv) { this.show(sv.dataset.subv); return; }
        if (e.target.closest('[data-rv]')) { ReviewUI.onClick(this, e); return; }
        if (SetupsUI.onClick(this, e) || FAUI.onClick(this, e)) return;
        if (this.on('picks') && PicksUI.onClick(this, e)) return;
        if (this.on('account') && PaperUI.onClick(this, e)) return;
        if (this.on('alerts') && Notify.onClick(this, e)) return;
        const hz = e.target.closest('[data-dec-hz]'); if (hz) { this.sideHz = hz.dataset.decHz; this.renderDecide(); return; }
        const a = e.target.closest('[data-act]');
        if (a) {
          const act = a.dataset.act;
          if (act === 'dec-draw' || act === 'council-draw') { this.setPlanHorizon(a.dataset.hz); U.toast('Đã vẽ kế hoạch lên biểu đồ', 'ok', 1500); return; }
          if (act === 'dec-settings') { DecisionUI.settings(this); return; }
          if (act === 'dec-council') { this.councilModal(); return; }
          if (act === 'dec-paper') { this.paperFromDecision(a.dataset.hz); return; }
        }
        const m = e.target.closest('[data-m]'); if (m) { e.stopPropagation(); this.onAction(m); return; }
        const o = e.target.closest('[data-open]'); if (o) this.openSymbol(o.dataset.open, 'decide');
      });
      main.addEventListener('change', (e) => {
        const t = e.target;
        if (PicksUI.onChange(this, e) || PaperUI.onChange(this, e) || Notify.onChange(this, e) || SetupsUI.onChange(this, e)) return;
        if (t.matches('[data-rv-scope]')) U.store.set('reviewScope', t.value);
        if (t.matches('[data-ms]')) this.onSetting(t);
        if (t.matches('[data-import]')) this.importConfig(t.files[0]);
      });
      main.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('[data-watch-add]')) this.addWatch(e.target.value); });
      U.$('#mTabs').onclick = (e) => { const b = e.target.closest('[data-sym]'); if (b) this.openSymbol(b.dataset.sym); };
      U.$('#mInstall').onclick = (e) => { if (e.target.closest('[data-m="install-x"]')) this.onAction(e.target.closest('[data-m]')); };
    },

    onAction(m) {
      const a = m.dataset.m, st = this.state;
      if (a === 'chart') this.show('chart');
      else if (a === 'star') { const s = st.symbol; st.watchlist = st.watchlist.includes(s) ? st.watchlist.filter((x) => x !== s) : [...st.watchlist, s]; this.saveState(); this.renderDecide(); U.toast(st.watchlist.includes(s) ? `Đã thêm ${s} vào danh mục` : `Đã bỏ ${s} khỏi danh mục`, 'ok', 1500); }
      else if (a === 'res') this.setRes(m.dataset.k);
      else if (a === 'range') this.chart.setRange(m.dataset.k);
      else if (a === 'ind') this.toggleIndicator(m.dataset.k);
      else if (a === 'sig') this.toggleSignal(m.dataset.k);
      else if (a === 'plan') this.setPlanHorizon(m.dataset.k);
      else if (a === 'marks') { st.consMarks = !st.consMarks; this.saveState(); this.applyDecision(); this.renderChartCtl(); }
      else if (a === 'more-ind') this.openIndicators();
      else if (a === 'wadd') this.addWatch(U.$('[data-watch-add]').value);
      else if (a === 'wdel') { st.watchlist = st.watchlist.filter((x) => x !== m.dataset.sym); this.saveState(); this.renderWatch(); }
      else if (a === 'wrefresh') { this.refreshWatch(); this.monitorWatchlist(true); }
      else if (a === 'theme') { st.theme = st.theme === 'dark' ? 'light' : 'dark'; document.documentElement.dataset.theme = st.theme; this.saveState(); this.chart.applyTheme(); this.chart.drawings.redraw(); this.renderSettings(); }
      else if (a === 'risk') DecisionUI.settings(this);
      else if (a === 'notify') this.askNotify();
      else if (a === 'export') this.exportConfig();
      else if (a === 'reload') location.reload();
      else if (a === 'install-x') { U.store.set('installHidden', true); U.$('#mInstall').classList.add('hidden'); }
    },

    /* ============================ NẠP DỮ LIỆU ============================ */
    openSymbol(sym, view) {
      sym = String(sym || '').trim().toUpperCase(); if (!sym) return;
      const st = this.state; st.symbol = sym; st.recent = [sym, ...(st.recent || []).filter((x) => x !== sym)].slice(0, 10);
      this.sideHz = null; this.saveState(); this.renderRecent(); this.loadSymbol();
      this.show(view || (this.view === 'chart' ? 'chart' : 'decide'));
    },
    renderRecent() {
      U.$('#mTabs').innerHTML = (this.state.recent || []).map((s) => `<button data-sym="${s}" class="${s === this.state.symbol ? 'on' : ''}">${s}</button>`).join('');
    },
    async loadSymbol() {
      const st = this.state; const sym = st.symbol, res = st.res; const my = ++this.token;
      U.$('#loading').classList.remove('hidden');
      this.decision = null; this.decisionBusy = true; this.extra = null; this.info = null;
      this.fa = U.isIndex(sym) ? null : FA.peek(sym); this.faEval = null; this.faProfile = null; this.faLoading = true;
      this.render();
      try {
        const [bars, info] = await Promise.all([DataAPI.candles(sym, res), DataAPI.stockInfo(sym).catch(() => null)]);
        if (my !== this.token) return;
        if (!bars.length) U.toast(`Không có dữ liệu cho mã ${sym}`, 'warn');
        this.info = info;
        this.chart.load(sym, res, bars, { exchange: info ? info.floor : U.isIndex(sym) ? 'INDEX' : '' });
        const daily = res === 'D' ? bars : await DataAPI.candles(sym, 'D').catch(() => []);
        if (my !== this.token) return;
        const isIdx = U.isIndex(sym);
        const [quote, foreign, index, pe, pb] = await Promise.all([
          DataAPI.quote(sym).catch(() => null), isIdx ? [] : DataAPI.foreign(sym, 30).catch(() => []),
          DataAPI.candles('VNINDEX', 'D', { ttl: 600 }).catch(() => []),
          isIdx ? [] : DataAPI.ratioHistory(sym, 'PRICE_TO_EARNINGS').catch(() => []), isIdx ? [] : DataAPI.ratioHistory(sym, 'PRICE_TO_BOOK').catch(() => []),
        ]);
        if (my !== this.token) return;
        this.extra = { symbol: sym, daily, info, quote, foreign, index, pe, pb };
        this.lastUpdate = Date.now(); this.lastErr = null;
        this.recomputeDecision();
        this.loadFA(sym, my);
        if (this.view === 'chart') this.renderChartCtl();
      } catch (e) {
        console.error(e);
        if (my === this.token) { this.lastErr = e.message; this.decisionBusy = false; U.toast('Lỗi tải dữ liệu: ' + e.message, 'err', 5000); this.render(); }
      } finally { if (my === this.token) U.$('#loading').classList.add('hidden'); }
    },

    /* ======================= THỜI GIAN THỰC (hỏi giá định kỳ) ======================= */
    startPolling() {
      clearInterval(this._pt);
      this._pt = setInterval(() => this.poll(), Math.max(5, Math.min(60, +this.state.refresh || 10)) * 1000);
    },
    async poll(force) {
      if (this._polling || (document.hidden && !force) || !this.extra) return;
      if (!U.isTradingTime() && !force && this.lastUpdate && Date.now() - this.lastUpdate < 5 * 60e3) return;
      this._polling = true;
      try {
        await this.refreshCurrent();
        if (this.on('watch')) await this.refreshWatch();
        this.lastErr = null;
        this.paperTick();
      } catch (e) { this.lastErr = e.message || 'lỗi mạng'; }
      finally { this._polling = false; this.renderLive(); }
    },
    async refreshCurrent() {
      const st = this.state; const bars = this.chart.bars; if (!bars.length || !this.extra) return;
      const sym = st.symbol, res = st.res, my = this.token;
      const last = bars[bars.length - 1];
      const intraday = !['D', 'W', 'M'].includes(res);
      const from = res === 'D' ? last.time - 3 * 86400 : intraday ? last.time - 7 * 3600 - 3600 : last.time - 21 * 86400;
      let fresh = await DataAPI.candles(sym, res, { from });
      if (my !== this.token) return;
      if (res === 'W' || res === 'M') fresh = fresh.filter((b) => b.time >= last.time);
      if (fresh.length) this.chart.update(bars.filter((b) => b.time < fresh[0].time).concat(fresh));
      const ex = this.extra;
      if (res === 'D') ex.daily = this.chart.bars;
      else if (ex.daily && ex.daily.length) {
        const dl = ex.daily; const f = await DataAPI.candles(sym, 'D', { from: dl[dl.length - 1].time - 3 * 86400 }).catch(() => []);
        if (f.length && my === this.token) ex.daily = dl.filter((b) => b.time < f[0].time).concat(f);
      }
      const q = await DataAPI.quote(sym).catch(() => null);
      if (my !== this.token) return;
      if (q) ex.quote = q;
      this.lastUpdate = Date.now();
      this.recomputeDecision();
    },
    renderLive() {
      const el = U.$('#mLive'); if (!el) return;
      const trading = U.isTradingTime(); const age = this.lastUpdate ? (Date.now() - this.lastUpdate) / 1000 : Infinity;
      let cls = 'off', txt = 'Ngoài giờ';
      if (DataAPI.demo) { cls = 'demo'; txt = 'Dữ liệu mẫu'; }
      else if (this.lastErr) { cls = 'err'; txt = 'Mất kết nối'; }
      else if (trading) { cls = age <= Math.max(5, +this.state.refresh || 10) * 2.5 ? 'live' : 'stale'; txt = cls === 'live' ? 'Trực tiếp' : 'Đang chờ'; }
      el.className = 'm-live ' + cls;
      el.innerHTML = `<i></i><span><b>${txt}</b>${this.lastUpdate ? hms(this.lastUpdate) : '--:--:--'}${!DataAPI.demo && DataAPI.source === 'DNSE' ? ' · DNSE' : ''}</span>`;
      el.title = this.lastUpdate ? `Cập nhật lúc ${hms(this.lastUpdate)} (giờ VN) · nguồn giá ${DataAPI.source || 'VNDirect'}` : '';
    },

    // cơ bản doanh nghiệp (fundamentals.js): tải nền, xong thì chấm lại cổng khuyến nghị
    async loadFA(sym, my) {
      if (U.isIndex(sym)) { this.faLoading = false; return; }
      const f = await FA.get(sym).catch(() => null);
      if (my !== this.token) return;
      this.fa = f; this.faLoading = false; this.recomputeDecision();
    },
    evalFA() {
      const ex = this.extra; const sym = this.state.symbol;
      this.faEval = this.fa && ex && ex.symbol === sym ? FA.evaluate(this.fa, { bars: ex.daily, index: ex.index, foreignNet: (ex.foreign || []).reduce((a, x) => a + (x.netVal || 0), 0) || null }) : null;
      if (this.faEval) FA.ev[sym] = this.faEval;
    },

    /* ============================ HỘI ĐỒNG AGENT ============================ */
    recomputeDecision() {
      const ex = this.extra; const sym = this.state.symbol;
      this.decisionBusy = false;
      if (!ex || ex.symbol !== sym || !ex.daily || ex.daily.length < 60) { this.decision = null; this.applyDecision(); return; }
      try { this.evalFA(); } catch (e) { console.warn('FA', e); }
      if (DataAPI.demo) { this.decision = null; this.decisionLocked = true; this.applyDecision(); return; }
      this.decisionLocked = false;
      try {
        this.decision = Agents.decide(ex.daily, { index: ex.index, pe: ex.pe, pb: ex.pb, foreign: ex.foreign, risk: this.state.risk, isIndex: U.isIndex(sym), tuned: Optimizer.get(), symbol: sym });
        if (this.decision && !U.isIndex(sym)) try { this.decision.gate = Setups.gate(this.decision, Setups.scan(ex.daily, ex.index), ex.index, this, sym, this.faEval); } catch (e) { console.warn('gate', e); }
        const lastT = ex.daily[ex.daily.length - 1].time;
        if (this.decision) this.decision.tentative = U.isTradingTime() && U.date(lastT) === U.date(Date.now() / 1000 + 7 * 3600);
      } catch (e) { console.error('Agents', e); this.decision = null; }
      this.applyDecision();
      DecisionUI.Alerts.check(this, sym, this.decision, true);
      try { Journal.evaluate(sym, ex.daily, this.state.risk); Journal.log(sym, this.decision); } catch (e) { console.warn('journal', e); }
      if (this.on('review')) this.renderReview();
      if (this.on('analysis') && this.apanels && this.apanels.tab !== 'scan') this.renderAnalysis();
    },
    applyDecision() {
      const d = this.decision, st = this.state;
      const h = d && st.plan !== 'none' ? d.horizons[st.plan] : null;
      this.chart.setPlan(h ? { ...h.plan, abbr: h.abbr, label: h.label, color: h.color, action: h.action, cls: h.cls, score100: h.score100, weight: h.size ? h.size.weight : 0, shares: h.size ? h.size.shares : 0 } : null);
      const marks = [];
      if (h && st.consMarks && st.res === 'D' && h.bt && this.extra) {
        for (const e of h.bt.events) { const b = this.extra.daily[e.i]; if (b) marks.push({ time: b.time, type: e.type, label: e.label, color: h.color, stop: e.label.startsWith('CẮT') }); }
      }
      this.chart.setExtraMarkers(marks);
      if (st.indicators.some((x) => x.id === 'consensus')) this.chart.computeAll();
      if (this.view === 'decide') this.renderDecide();
      if (this.view === 'chart') this.renderChartHead();
    },
    setPlanHorizon(k) {
      const st = this.state; st.plan = k; if (k !== 'none') this.sideHz = k;
      this.saveState(); this.applyDecision(); if (this.view === 'chart') this.renderChartCtl();
    },
    councilModal() {
      const m = U.modal({ title: `${U.icon('grid', 16)} Hội đồng Agent · ${this.state.symbol}`, wide: true, footer: null, body: DecisionUI.council(this) });
      m.body.addEventListener('click', (e) => { const b = e.target.closest('[data-act="council-draw"]'); if (b) { this.setPlanHorizon(b.dataset.hz); m.close(); this.show('chart'); } });
    },
    onAlert() { if (this.view === 'decide') this.renderDecide(); },

    /* ============================ MÀN QUYẾT ĐỊNH ============================ */
    quoteInfo() {
      const ex = this.extra, sym = this.state.symbol;
      const bars = ex && ex.daily && ex.daily.length ? ex.daily : this.chart.bars;
      if (!bars || !bars.length) return null;
      const b = bars[bars.length - 1], pv = bars.length > 1 ? bars[bars.length - 2] : b;
      const q = ex && ex.quote; const same = q && q.date === ISO(b.time);
      const ref = same && q.ref ? q.ref : pv.close;
      let ceil = same ? q.ceil : null, floor = same ? q.floor : null, approx = false;
      const exch = (this.info && this.info.floor) || (q && q.exchange);
      if ((!ceil || !floor) && BAND[exch] && !U.isIndex(sym)) { ({ ceil, floor } = MD.band(ref, exch)); approx = true; }
      const price = b.close, chg = price - ref, pct = ref ? (chg / ref) * 100 : 0;
      const tol = ref * 0.0005;
      const cls = ceil && price >= ceil - tol ? 'ceil' : floor && price <= floor + tol ? 'floorc' : U.cls(chg);
      return { b, ref, ceil, floor, approx, price, chg, pct, cls, exch, vol: same && q.volume ? q.volume : b.volume, value: same ? q.value : null };
    },
    heroHtml() {
      const sym = this.state.symbol; const P = (v) => U.price(v, sym); const z = this.quoteInfo();
      const name = this.info ? (this.info.shortName || this.info.companyName || '') : '';
      const star = this.state.watchlist.includes(sym);
      if (!z) return `<div class="m-hero-row"><div><div class="m-sym">${sym}</div><div class="muted small">${U.esc(name)}</div></div></div><div class="muted">Đang tải giá…</div>`;
      const today = U.date(Date.now() / 1000 + 7 * 3600) === U.date(z.b.time);
      return `
        <div class="m-hero-row">
          <div class="m-hero-l"><div class="m-sym">${sym} <small>${U.esc(z.exch || '')}</small></div><div class="muted small m-name">${U.esc(name)}</div></div>
          <button class="icon-btn star ${star ? 'on' : ''}" data-m="star" aria-label="Thêm/bỏ khỏi danh mục">${U.icon('star', 20)}</button>
        </div>
        <div class="m-price ${z.cls}">${P(z.price)} <span>${U.signed(z.chg, U.isIndex(sym) ? 2 : 0)} · ${U.pct(z.pct)}</span></div>
        <div class="m-trio">
          ${z.ceil ? `<div class="ceil">Trần<b>${z.approx ? '≈' : ''}${P(z.ceil)}</b></div>` : ''}
          <div class="ref">TC<b>${P(z.ref)}</b></div>
          ${z.floor ? `<div class="floorc">Sàn<b>${z.approx ? '≈' : ''}${P(z.floor)}</b></div>` : ''}
          <div>Cao<b>${P(z.b.high)}</b></div><div>Thấp<b>${P(z.b.low)}</b></div><div>KL<b>${U.vol(z.vol)}</b></div>
        </div>
        <div class="m-upd muted small">${today ? (U.isTradingTime() ? '● Phiên đang chạy' : 'Phiên hôm nay') : 'Phiên ' + U.date(z.b.time)} · cập nhật ${this.lastUpdate ? hms(this.lastUpdate) : '—'}</div>`;
    },
    renderDecide() {
      const el = U.$('#vDecide'); if (!el) return;
      const d = this.decision, st = this.state;
      const hk = this.sideHz || (st.plan !== 'none' ? st.plan : d && d.best) || 'medium';
      const h = d && (d.horizons[hk] || Object.values(d.horizons)[0]);
      const bars = this.extra && this.extra.daily;
      const sc = el.scrollTop;
      el.innerHTML = `
        <section class="card m-hero">${this.heroHtml()}</section>
        ${FAUI.card(this)}
        ${bars && bars.length > 20 ? `<section class="card m-mini">${miniChart(bars, h, st.symbol)}
          <div class="m-mini-foot"><span class="muted small">${h ? `Kế hoạch ${h.label}: <b class="up">MT</b> · <b class="accent">vùng mua</b> · <b class="down">CL</b>` : '90 phiên gần nhất'}</span>
          <button class="btn xs ghost" data-m="chart">${U.icon('candle', 13)} Biểu đồ đầy đủ</button></div></section>` : ''}
        ${bars && bars.length > 60 && !U.isIndex(st.symbol) ? `<section class="card"><h4>${U.icon('layers', 14)} Đa khung thời gian</h4>${MTF.html(MTF.cache[st.symbol] && MTF.cache[st.symbol].r)}</section>` : ''}
        <div class="m-panel">${DecisionUI.panel(this)}</div>
        ${!U.isIndex(st.symbol) ? `<section class="card"><h4>${U.icon('calendar', 14)} Tin tức & sự kiện</h4>${MTF.newsHtml(MTF.news[st.symbol])}</section>` : ''}
        <div class="m-swipe-hint">Vuốt trái/phải để chuyển mã theo danh mục theo dõi</div>`;
      el.scrollTop = sc;
      if (bars && bars.length > 60 && !U.isIndex(st.symbol)) {
        const sym = st.symbol; const again = () => { if (this.state.symbol === sym && this.on('decide')) this.renderDecide(); };
        if (!MTF.cache[sym] && this._mtfAsk !== sym) { this._mtfAsk = sym; MTF.load(sym, bars).then(again); }
        if (!MTF.news[sym] && this._nwAsk !== sym) { this._nwAsk = sym; MTF.loadNews(sym).then(again); }
      }
    },

    /* ============================ MÀN BIỂU ĐỒ ============================ */
    renderChartHead() {
      const el = U.$('#mChartHead'); if (!el) return;
      const sym = this.state.symbol; const z = this.quoteInfo(); const d = this.decision;
      const h = d && this.state.plan !== 'none' ? d.horizons[this.state.plan] : null;
      el.innerHTML = `<b class="m-sym-s">${sym}</b>${z ? `<span class="${z.cls}">${U.price(z.price, sym)} <small>${U.pct(z.pct)}</small></span>` : ''}
        ${h ? `<span class="pill ${h.cls}">${h.abbr} ${h.action} ${h.score100}</span>` : this.decisionLocked ? '<span class="tag ref">khoá KN</span>' : ''}
        ${d && d.tentative ? '<span class="tag ref">⏳ tạm tính</span>' : ''}`;
    },
    renderChartCtl() {
      this.renderChartHead();
      const st = this.state; const on = new Set(st.indicators.map((x) => x.id));
      U.$('#mChartCtl').innerHTML = `
        <div class="seg">${MRES.map(([k, l]) => `<button data-m="res" data-k="${k}" class="${st.res === k ? 'on' : ''}">${l}</button>`).join('')}</div>
        <div class="seg" id="mRangeSeg">${rangesFor(st.res).map((k) => `<button data-m="range" data-k="${k}" data-range="${k}" class="${st.range === k ? 'on' : ''}">${RLABEL[k]}</button>`).join('')}</div>`;
      U.$('#mChartCtl2').innerHTML = `
        <div class="m-ctl-row"><span class="muted small">Kế hoạch:</span>
          <div class="seg">${Object.values(Agents.HORIZONS).map((hz) => `<button data-m="plan" data-k="${hz.key}" class="${st.plan === hz.key ? 'on' : ''}">${hz.abbr}</button>`).join('')}<button data-m="plan" data-k="none" class="${st.plan === 'none' ? 'on' : ''}">Ẩn</button></div>
          <button class="chip-tg ${st.consMarks ? 'on' : ''}" data-m="marks">Điểm M/B</button></div>
        <div class="m-ctl-row"><span class="muted small">Robot tín hiệu:</span></div>
        <div class="chips">${Signals.list.map((s) => `<button data-m="sig" data-k="${s.id}" class="${(st.signals || {})[s.id] ? 'on' : ''}" title="${U.esc(s.desc)}">${U.esc(s.button ? s.button.replace("ROBOT", "Robot") : s.short)}</button>`).join('')}</div>
        <div class="m-ctl-row"><span class="muted small">Chỉ báo:</span></div>
        <div class="chips">${MIND.map(([id, l]) => `<button data-m="ind" data-k="${id}" class="${on.has(id) ? 'on' : ''}">${l}</button>`).join('')}<button data-m="more-ind">＋ Khác</button></div>
        <div class="note">Chạm giữ rồi kéo trên biểu đồ để xem giá từng phiên; hai ngón để phóng to. Hộp kế hoạch bên phải: vùng mua, cắt lỗ, mục tiêu của kỳ hạn đã chọn.</div>`;
    },
    markRange(key) { U.$$('#mRangeSeg [data-range]').forEach((b) => b.classList.toggle('on', b.dataset.range === key)); },
    setRes(res) {
      const st = this.state; if (st.res === res) return;
      st.res = res; st.range = { 5: '5n', 15: '5n', 60: '1t', D: '6t', W: '5y' }[res] || '6t';
      this.saveState(); this.renderChartCtl(); this.loadSymbol();
    },
    toggleIndicator(id, params) {
      const st = this.state; const ex = st.indicators.find((x) => x.id === id);
      if (ex) st.indicators = st.indicators.filter((x) => x !== ex); else st.indicators.push(newInd(id, params));
      this.afterIndicatorsChange();
    },
    // bật/tắt robot tín hiệu (mũi tên MUA/BÁN trên nến), giống hàng nút robot ở bản máy tính
    toggleSignal(id) {
      const s = this.state.signals || (this.state.signals = {});
      if (s[id]) delete s[id]; else s[id] = U.clone(Signals.get(id).params);
      this.saveState(); this.chart.computeSignals(); this.renderChartCtl();
      const on = !!s[id]; const sg = Signals.get(id);
      U.toast(`${on ? 'Bật' : 'Tắt'} ${sg.name}${on ? ': mũi tên xanh = MUA, đỏ = BÁN' : ''}`, 'ok', 2200);
    },
    removeIndicator(uid) { this.state.indicators = this.state.indicators.filter((x) => x.uid !== uid); this.afterIndicatorsChange(); },
    moveIndicator(uid, dir) {
      const L = this.state.indicators; const i = L.findIndex((x) => x.uid === uid); const j = i + dir;
      if (i < 0 || j < 0 || j >= L.length) return; [L[i], L[j]] = [L[j], L[i]]; this.afterIndicatorsChange();
    },
    afterIndicatorsChange() { this.saveState(); this.chart.rebuild(true); if (this.view === 'chart') { this.renderChartCtl(); setTimeout(() => this.chart.layout(), 30); } },
    openIndicators() {
      const on = new Set(this.state.indicators.map((x) => x.id));
      const body = `<div class="m-indlist">${IndicatorRegistry.list.map((d) => `<button class="m-ind ${on.has(d.id) ? 'on' : ''}" data-id="${d.id}"><b>${U.esc(d.short || d.id)}</b><span>${U.esc(d.name)}</span><i>${on.has(d.id) ? '✓' : '+'}</i></button>`).join('')}</div>`;
      const m = U.modal({ title: 'Chỉ báo', subtitle: 'Chạm để bật/tắt. Trên điện thoại nên bật ít khung để biểu đồ đủ lớn.', body, footer: null });
      m.body.onclick = (e) => { const b = e.target.closest('[data-id]'); if (!b) return; this.toggleIndicator(b.dataset.id); m.close(); };
    },
    openIndicatorSettings(uid) {
      const ind = this.state.indicators.find((x) => x.uid === uid); if (!ind) return;
      const def = IndicatorRegistry.get(ind.id);
      const save = (p) => { ind.params = p; this.saveState(); this.chart.computeAll(); };
      if (def.special === 'ma') {
        const L = ind.params.lines;
        const body = `<div class="form-grid">${L.map((l, k) => `<label>Đường ${k + 1}<span class="m-row2"><select class="input" data-t="${k}">${['SMA', 'EMA', 'WMA'].map((t) => `<option ${l.type === t ? 'selected' : ''}>${t}</option>`).join('')}</select><input class="input" type="number" min="2" max="400" data-p="${k}" value="${l.period}"></span></label>`).join('')}</div>`;
        const m = U.modal({ title: 'Đường trung bình động', body, footer: '<button class="btn ghost" data-a="no">Huỷ</button><span class="grow"></span><button class="btn primary" data-a="ok">Lưu</button>' });
        m.foot.onclick = (e) => {
          const a = e.target.closest('[data-a]'); if (!a) return;
          if (a.dataset.a === 'ok') save({ lines: L.map((l, k) => ({ ...l, type: U.$(`[data-t="${k}"]`, m.body).value, period: Math.max(2, +U.$(`[data-p="${k}"]`, m.body).value || l.period) })) });
          m.close();
        };
        return;
      }
      const schema = def.schema || []; if (!schema.length) { U.toast('Chỉ báo này không có thông số để chỉnh', 'info'); return; }
      const body = `<p class="muted">${U.esc(def.desc || '')}</p><div class="form-grid">${schema.map((f) => `<label>${U.esc(f.label)}<input class="input" type="number" step="${f.step || 1}" data-k="${f.k}" value="${ind.params[f.k] ?? def.defaults[f.k]}"></label>`).join('')}</div>`;
      const m = U.modal({ title: 'Cài đặt: ' + U.esc(def.title(ind.params)), body, footer: '<button class="btn ghost" data-a="def">Mặc định</button><span class="grow"></span><button class="btn primary" data-a="ok">Lưu</button>' });
      m.foot.onclick = (e) => {
        const a = e.target.closest('[data-a]'); if (!a) return;
        if (a.dataset.a === 'def') { U.$$('[data-k]', m.body).forEach((i) => { i.value = def.defaults[i.dataset.k]; }); return; }
        const p = { ...ind.params }; U.$$('[data-k]', m.body).forEach((i) => { p[i.dataset.k] = +i.value; }); save(p); m.close();
      };
    },

    /* ============================ MÀN DANH MỤC ============================ */
    async refreshWatch() {
      const list = this.state.watchlist; if (!list.length) return;
      try { const q = await DataAPI.quotes(list); Object.assign(this.quotes, q); this.watchAt = Date.now(); } catch (e) { /* bỏ qua */ }
      // giá trong phiên lấy từ nến ngày đã theo dõi (mới hơn bảng giá cuối ngày)
      if (this.on('watch')) this.renderWatch();
    },
    watchPrice(s) {
      const q = this.quotes[s]; const bars = this.wlBars[s];
      if (bars && bars.length > 1) {
        const b = bars[bars.length - 1];
        if (!q || ISO(b.time) > (q.date || '')) { const r = bars[bars.length - 2].close; return { close: b.close, ref: r, change: b.close - r, pct: ((b.close / r) - 1) * 100, volume: b.volume }; }
      }
      return q || null;
    },
    renderWatch() {
      const el = U.$('#vWatch'); if (!el) return;
      const list = this.state.watchlist;
      const AB = { 'MUA MẠNH': 'M+', MUA: 'M', 'THEO DÕI': 'TD', 'GIẢM TỶ TRỌNG': 'G', BÁN: 'B' };
      const focus = document.activeElement && document.activeElement.matches && document.activeElement.matches('[data-watch-add]');
      el.innerHTML = `
        <div class="m-watch-top"><input class="input" data-watch-add placeholder="Thêm mã (VD: FPT, MWG)" autocapitalize="characters"><button class="btn primary" data-m="wadd">${U.icon('plus', 15)}</button>
          <button class="btn ghost" data-m="wrefresh" aria-label="Cập nhật">${U.icon('refresh', 15)}</button></div>
        <div class="m-wl">${list.map((s) => {
          const q = this.watchPrice(s); const d = this.wlDec[s];
          const hz = d && d.horizons ? ['short', 'medium', 'long'].map((k) => d.horizons[k]).filter(Boolean) : [];
          const buyH = hz.filter((h) => h.cls === 'up'); const tp = (this.wlT || {})[s];
          return `<div class="m-wrow" data-open="${s}">
            <div class="m-w1"><b>${s}</b>${buyH.length ? `<small class="up">${buyH.map((h) => h.abbr).join('·')} mua</small>` : ''}</div>
            <div class="m-w2 ${Board.cls(q)} ${Board.flash(s, q)}"><b>${q ? U.price(q.close, s) : '…'}</b><small>${q ? `${U.pct(q.pct)} · ${Board.vol(q.volume)}` : ''}</small>${q && q.ceil ? `<small class="m-wcf"><span class="pb-ceil">${U.price(q.ceil, s)}</span> <span class="ref">${U.price(q.ref, s)}</span> <span class="pb-floor">${U.price(q.floor, s)}</span></small>` : ''}</div>
            <div class="m-w3">${tp && (tp.fresh || tp.sell) ? `<span class="pill ${tp.fresh ? 'up' : 'down'}" title="Robot T+">T+ ${tp.fresh ? 'M' : 'B'}</span>` : ''}${hz.length ? hz.map((h) => `<span class="pill ${h.cls}" title="${h.label}: ${h.action}">${h.abbr} ${AB[h.action] || ''}<small>${h.score100}</small></span>`).join('') : `<span class="muted small">${DataAPI.demo ? 'khoá' : '…'}</span>`}</div>
            <button class="icon-btn xs" data-m="wdel" data-sym="${s}" aria-label="Bỏ ${s}">${U.icon('x', 13)}</button></div>`;
        }).join('') || '<div class="empty">Danh mục trống — thêm mã ở ô phía trên.</div>'}</div>
        <div class="note">Màu giá kiểu bảng điện: tím = trần, vàng = tham chiếu, xanh lam = sàn; ô giá nháy khi giá đổi. Dòng nhỏ: trần · TC · sàn. T+ M / T+ B = Robot T+ vừa cho mua / đang báo bán · M+ = mua mạnh · M = mua · TD = theo dõi · G = giảm tỷ trọng · B = bán; số nhỏ là điểm đồng thuận 0–100. Giá cập nhật theo chu kỳ làm mới; điểm Hội đồng Agent tính lại mỗi phút trong giờ giao dịch và báo khi khuyến nghị đổi.${this.watchAt ? ` Lần cuối: ${hms(this.watchAt)}.` : ''}</div>`;
      if (focus) U.$('[data-watch-add]', el).focus();
    },
    addWatch(v) {
      const syms = String(v || '').toUpperCase().split(/[\s,;]+/).filter(Boolean); if (!syms.length) return;
      const st = this.state; syms.forEach((s) => { if (!st.watchlist.includes(s)) st.watchlist.push(s); });
      this.saveState(); this.renderWatch(); this.refreshWatch(); this.monitorWatchlist(true);
    },
    async monitorWatchlist(force) {
      const al = this.state.alerts || {}; if ((al.watch === false && !force) || this._wlBusy) return;
      this._wlBusy = true;
      try {
        const idx = (this.extra && this.extra.index && this.extra.index.length) ? this.extra.index : await DataAPI.candles('VNINDEX', 'D', { ttl: 600 }).catch(() => []);
        const from0 = Math.floor(Date.now() / 1000) - 460 * 86400;
        for (const s of this.state.watchlist.slice(0, 25)) {
          try {
            let bars = this.wlBars[s];
            if (!bars) bars = await DataAPI.candles(s, 'D', { from: from0 });
            else { const f = await DataAPI.candles(s, 'D', { from: bars[bars.length - 1].time - 3 * 86400 }); if (f.length) bars = bars.filter((b) => b.time < f[0].time).concat(f); }
            this.wlBars[s] = bars;
            if (DataAPI.demo) { this.wlDec[s] = null; continue; }
            const [pe, pb] = U.isIndex(s) ? [[], []] : await Promise.all([DataAPI.ratioHistory(s, 'PRICE_TO_EARNINGS').catch(() => []), DataAPI.ratioHistory(s, 'PRICE_TO_BOOK').catch(() => [])]);
            const d = Agents.decide(bars, { index: idx, pe, pb, light: true, risk: this.state.risk, isIndex: U.isIndex(s), tuned: Optimizer.get(), symbol: s });
            this.wlDec[s] = d; (this.wlT = this.wlT || {})[s] = U.isIndex(s) ? null : Screener.tplusFresh(bars);
            const fe = U.isIndex(s) ? null : await FA.get(s).then((f) => (f ? FA.evaluate(f, { bars, index: idx }) : null)).catch(() => null);
            if (fe) FA.ev[s] = fe;
            try { if (d && !U.isIndex(s)) { d.gate = Setups.gate(d, Setups.scan(bars, idx), idx, this, s, fe); Notify.setupAlerts(this, s, d); } } catch (e) { /* */ }
            try { Journal.evaluate(s, bars, this.state.risk); if (d) Journal.log(s, { ...d, tentative: U.isTradingTime() && U.date(bars[bars.length - 1].time) === U.date(Date.now() / 1000 + 7 * 3600) }); } catch (e) { /* */ }
            if (s !== this.state.symbol) DecisionUI.Alerts.check(this, s, d, false);
          } catch (e) { /* bỏ qua mã lỗi */ }
          if (this.on('watch')) this.renderWatch();
        }
      } finally { this._wlBusy = false; }
      if (this.on('watch')) this.renderWatch();
      if (this.on('review')) this.renderReview();
    },

    /* ============================ MÀN RÀ SOÁT ============================ */
    renderReview() {
      const el = U.$('#vReview'); if (!el || !this.on('review')) return;
      const sc = window.scrollY; el.innerHTML = ReviewUI.html(this, true); window.scrollTo(0, sc);
    },

    /* ============================ MÀN CÀI ĐẶT ============================ */
    renderSettings() {
      const el = U.$('#vSettings'); if (!el) return;
      const st = this.state, r = st.risk; const t = Optimizer.get();
      const lan = /^https?:$/.test(location.protocol) && !/^(localhost|127\.)/.test(location.hostname);
      el.innerHTML = `
        <section class="card"><h4>${U.icon('sliders', 14)} Vốn & rủi ro</h4>
          <div class="kv"><span>Vốn</span><b>${U.num(r.capital / 1e6, 0)} triệu</b></div>
          <div class="kv"><span>Rủi ro tối đa mỗi lệnh</span><b>${U.num(r.riskPct, 1)}% vốn</b></div>
          <div class="kv"><span>Tỷ trọng tối đa 1 mã · số mã tối đa</span><b>${U.num(r.maxWeight, 0)}% · ${r.maxPositions}</b></div>
          <div class="kv"><span>Phí / thuế bán</span><b>${r.feePct}% · ${r.taxPct}%</b></div>
          <button class="btn primary" data-m="risk">Sửa vốn, rủi ro & cảnh báo</button></section>
        <section class="card"><h4>${U.icon('activity', 14)} Thời gian thực</h4>
          <label class="m-set">Làm mới giá trong giờ giao dịch
            <select class="input" data-ms="refresh">${[5, 10, 15, 30, 60].map((s) => `<option value="${s}" ${+st.refresh === s ? 'selected' : ''}>mỗi ${s} giây</option>`).join('')}</select></label>
          <div class="note">Ứng dụng hỏi giá từ máy chủ dữ liệu công khai theo chu kỳ trên (không phải luồng khớp lệnh trực tiếp), nên giá có thể trễ vài giây đến vài phút. Ngoài giờ (trước 9:00, sau 15:00, cuối tuần) chỉ kiểm tra 5 phút/lần. Khi bạn mở lại ứng dụng, giá được cập nhật ngay.</div>
          <button class="btn ghost" data-m="notify">${'Notification' in window && Notification.permission === 'granted' ? 'Đã bật thông báo' : 'Bật thông báo khi có cảnh báo'}</button></section>
        <section class="card"><h4>${U.icon('refresh', 14)} Thông số Hội đồng Agent</h4>
          <div class="kv"><span>Đang dùng</span><b>${t ? `tối ưu ngày ${t.date.split('-').reverse().join('/')}` : 'mặc định'}</b></div>
          <div class="note">Rà soát & tối ưu ở thẻ <b>Rà soát</b>. Nếu đã rà soát trên máy tính, dùng <b>Xuất cấu hình</b> ở máy tính rồi <b>Nhập cấu hình</b> ở đây để mang thông số tối ưu, danh mục và sổ khuyến nghị sang điện thoại.</div>
          <div class="dec-btns"><button class="btn ghost" data-m="export">${U.icon('download', 14)} Xuất cấu hình</button>
            <label class="btn ghost">${U.icon('upload', 14)} Nhập cấu hình<input type="file" accept=".json,application/json" data-import hidden></label></div></section>
        <section class="card"><h4>${U.icon('phone', 14)} Giao diện</h4>
          <div class="dec-btns"><button class="btn ghost" data-m="theme">${U.icon(st.theme === 'dark' ? 'sun' : 'moon', 14)} ${st.theme === 'dark' ? 'Nền sáng' : 'Nền tối'}</button>
            <a class="btn ghost" href="index.html?desktop=1">${U.icon('panel', 14)} Giao diện máy tính</a><button class="btn ghost" data-m="reload">${U.icon('refresh', 14)} Tải lại</button></div>
          <div class="note"><b>Cài như ứng dụng:</b> iPhone (Safari): nút Chia sẻ → "Thêm vào MH chính". Android (Chrome): menu ⋮ → "Thêm vào màn hình chính".<br>
          ${lan ? `Đang mở qua mạng nội bộ (${U.esc(location.host)}). Máy tính chạy <code>server.py --lan</code> phải bật trong lúc dùng.` : 'Mở trên điện thoại: chạy <code>python3 server.py --lan</code> trên máy tính, rồi mở địa chỉ nó in ra trên điện thoại (cùng mạng Wi-Fi).'}</div></section>
        <section class="card"><h4>${U.icon('info', 14)} Dữ liệu</h4>
          <div class="kv"><span>Nguồn</span><b>${DataAPI.demo ? '<span class="ref">DỮ LIỆU MẪU</span>' : `${U.esc(DataAPI.source || 'VNDirect')} (công khai)${DataAPI.source === 'DNSE' ? ' · dự phòng' : ''}`}</b></div>
          <div class="kv"><span>Lần cập nhật cuối</span><b>${this.lastUpdate ? hms(this.lastUpdate) : '—'}</b></div>
          <div class="kv"><span>Sổ khuyến nghị</span><b>${Journal.all().length} dòng</b></div>
          <div class="note">Mọi cài đặt, sổ khuyến nghị và thông số tối ưu lưu trong trình duyệt của máy này. Xoá dữ liệu trình duyệt sẽ mất chúng — nên Xuất cấu hình định kỳ.</div></section>
        <p class="m-disc">${U.esc(CFG.appName)} · công cụ hỗ trợ phân tích, không phải lời khuyên đầu tư. Kết quả quá khứ không bảo đảm kết quả tương lai.</p>`;
    },
    onSetting(t) {
      const k = t.dataset.ms;
      if (k === 'refresh') { this.state.refresh = +t.value; this.saveState(); this.startPolling(); U.toast(`Làm mới giá mỗi ${t.value} giây`, 'ok', 1500); }
    },
    async askNotify() {
      if (!('Notification' in window)) { U.toast('Trình duyệt này không hỗ trợ thông báo. Trên iPhone, hãy thêm ứng dụng vào màn hình chính trước.', 'warn', 5000); return; }
      const p = await Notification.requestPermission();
      if (p === 'granted') { this.state.alerts = { ...this.state.alerts, notify: true }; this.saveState(); U.toast('Đã bật thông báo', 'ok'); }
      else U.toast('Chưa được phép gửi thông báo', 'warn');
      this.renderSettings();
    },
    exportConfig() {
      const all = U.store.all(); delete all.allStocks;
      U.download(`stocklab_cau_hinh_${U.todayISO()}.json`, JSON.stringify({ app: CFG.appName, exported: new Date().toISOString(), data: all }, null, 2), 'application/json');
      U.toast('Đã xuất file cấu hình', 'ok');
    },
    async importConfig(file) {
      if (!file) return;
      try {
        const j = JSON.parse(await file.text());
        if (!j || !j.data) throw new Error('File không đúng định dạng sao lưu của ứng dụng');
        if (!(await U.confirm('Nhập cấu hình sẽ thay danh mục, vốn & rủi ro, thông số tối ưu và sổ khuyến nghị trên máy này. Tiếp tục?', 'Nhập'))) return;
        Object.entries(j.data).forEach(([k, v]) => U.store.set(k, v));
        location.reload();
      } catch (e) { U.toast('Lỗi nhập cấu hình: ' + e.message, 'err', 5000); }
    },
  };

  window.App = M;
  document.addEventListener('DOMContentLoaded', async () => {
    if (!window.LightweightCharts) { document.body.innerHTML = '<p style="padding:24px;font-family:sans-serif">Thiếu thư viện biểu đồ (vendor/lightweight-charts.standalone.production.js). Hãy giữ nguyên cấu trúc thư mục.</p>'; return; }
    if (window.Sync) await Sync.init().catch(() => false);
    M.init();
  });
})();
