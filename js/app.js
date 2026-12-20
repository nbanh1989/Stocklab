/* =====================================================================
 * ĐIỀU PHỐI ỨNG DỤNG: trạng thái, thanh tiêu đề, băng giá, tab mã,
 * thanh công cụ biểu đồ, hộp thoại chỉ báo, xuất/nhập, tự động cập nhật.
 * ===================================================================== */
(function () {
  const CFG = window.APP_CONFIG;
  const STATE_VER = 1;
  const RES_LIST = [['1', '1m', '1 phút'], ['5', '5m', '5 phút'], ['15', '15m', '15 phút'], ['60', '1h', '1 giờ'], ['D', 'D', '1 ngày'], ['W', 'W', '1 tuần'], ['M', 'M', '1 tháng']];
  const TYPES = [['candle', 'Nến Nhật'], ['heikin', 'Heikin Ashi'], ['bar', 'Thanh OHLC'], ['line', 'Đường'], ['area', 'Vùng']];
  const RANGES = [['1n', '1 ngày'], ['5n', '5 ngày'], ['1t', '1 tháng'], ['3t', '3 tháng'], ['6t', '6 tháng'], ['1y', '1 năm'], ['5y', '5 năm'], ['all', 'Tất cả']];
  const DRAW_TOOLS = [['cursor', 'cursor', 'Con trỏ (chọn / kéo nét vẽ)'], ['trend', 'trend', 'Đường xu hướng — kéo hoặc bấm 2 điểm'], ['hline', 'hline', 'Đường ngang hỗ trợ/kháng cự — bấm để đặt'],
    ['rect', 'rect', 'Hình hộp vùng giá — kéo thả'], ['fib', 'fib', 'Thoái lui Fibonacci (0.236 → 0.786)'], ['measure', 'ruler', 'Thước đo biên độ tăng/giảm (%)'], ['text', 'text', 'Ghi chú chữ trên biểu đồ']];

  const defaultState = () => ({
    v: STATE_VER, symbol: CFG.defaultSymbol, tabs: [CFG.defaultSymbol], res: 'D', chartType: 'candle', range: '6t',
    indicators: CFG.defaultIndicators.map((x) => ({ uid: U.uid(), id: x.id, params: U.clone(x.params || IndicatorRegistry.get(x.id).defaults) })),
    signals: Object.fromEntries(CFG.defaultSignals.map((id) => [id, U.clone(Signals.get(id).params)])),
    watchlist: [...CFG.watchlist], theme: 'dark', scalePct: false, scaleLog: false, scaleAuto: true,
    // Hội đồng Agent: kỳ hạn đang vẽ kế hoạch ('short' | 'medium' | 'long' | 'none'), vốn & rủi ro, cảnh báo
    plan: 'medium', consMarks: true, risk: { ...Agents.DEFAULT_RISK }, alerts: { on: true, sound: true, notify: false, watch: true },
  });

  // Bố cục mẫu: chọn nhanh bộ chỉ báo theo phong cách giao dịch
  const PRESETS = {
    swing: { label: 'Lướt sóng T+ (ngắn hạn)', res: 'D', range: '3t', plan: 'short', signals: ['tplus', 'robot2'],
      indicators: [{ id: 'ma', params: { lines: [{ type: 'EMA', period: 10, color: '#fde047' }, { type: 'EMA', period: 20, color: '#f59e0b' }, { type: 'SMA', period: 50, color: '#38bdf8' }] } }, { id: 'bb' }, { id: 'vol' }, { id: 'consensus' }, { id: 'macd' }, { id: 'stoch' }] },
    medium: { label: 'Trung hạn (xu hướng & dòng tiền)', res: 'D', range: '1y', plan: 'medium', signals: ['robot1', 'cross'],
      indicators: [{ id: 'ma', params: { lines: [{ type: 'SMA', period: 20, color: '#f59e0b' }, { type: 'SMA', period: 50, color: '#38bdf8' }, { type: 'SMA', period: 150, color: '#f472b6' }, { type: 'SMA', period: 200, color: '#c084fc' }] } }, { id: 'vol' }, { id: 'consensus' }, { id: 'mcdx' }, { id: 'rsi' }, { id: 'macd' }] },
    long: { label: 'Dài hạn (tuần, định giá)', res: 'W', range: '5y', plan: 'long', signals: [],
      indicators: [{ id: 'ma', params: { lines: [{ type: 'SMA', period: 10, color: '#f59e0b' }, { type: 'SMA', period: 40, color: '#c084fc' }] } }, { id: 'vol' }, { id: 'rsi' }, { id: 'pe' }, { id: 'pb' }] },
    default: { label: 'Mặc định', res: 'D', range: '6t', plan: 'medium', signals: CFG.defaultSignals, indicators: CFG.defaultIndicators },
  };

  const App = {
    state: null,
    cache: {},
    token: 0,

    /* ======================= KHỞI ĐỘNG ======================= */
    init() {
      const saved = U.store.get('state', null);
      this.state = saved && saved.v === STATE_VER ? { ...defaultState(), ...saved } : defaultState();
      this.state.indicators = this.state.indicators.filter((x) => IndicatorRegistry.get(x.id));
      document.documentElement.dataset.theme = this.state.theme;
      document.title = `${CFG.appName} — ${CFG.tagline}`;
      U.$('#appName').textContent = CFG.appName;
      U.$('#appBadge').textContent = CFG.appBadge;
      U.$('#tagline').textContent = CFG.tagline;
      U.$('#footName').textContent = CFG.appName;

      this.wlBars = {}; this.wlDec = {};
      this.chart = new ChartManager(U.$('#chartRoot'), this);
      this.panels = new Panels(U.$('#analysis'), this);
      this.sidebar = new Sidebar(U.$('#sidebar'), this);
      this.sidebar.render();

      this.buildToolbar();
      this.bindHeader();
      this.renderTabs();
      DataAPI.onStatus((demo) => {
        U.$$('.demo-flag').forEach((e) => e.classList.toggle('hidden', !demo));
        U.$('#demoBanner').classList.toggle('hidden', !demo);
        const fs = U.$('#footSrc'); if (fs) fs.textContent = demo ? 'VNDirect/DNSE — đang lỗi, dùng DỮ LIỆU MẪU' : DataAPI.source === 'DNSE' ? 'DNSE (dự phòng, VNDirect đang lỗi)' : 'VNDirect';
        if (!demo && this.decisionLocked) this.recomputeDecision();
      });
      DataAPI.loadAllStocks();
      this.loadSymbol();
      this.renderTape(); this.refreshTape();
      setInterval(() => this.refreshTape(), 30000);
      setInterval(() => this.tick(), CFG.refreshSeconds * 1000);
      setInterval(() => this.renderMarket(), 15000); this.renderMarket();
      // theo dõi danh mục: lần đầu sau 6 giây, sau đó mỗi phút trong giờ giao dịch
      setTimeout(() => this.monitorWatchlist(), 6000);
      setInterval(() => { if (U.isTradingTime() && !document.hidden) this.monitorWatchlist(); }, 60000);
      // tài khoản ảo, Robot, cảnh báo danh mục đang đầu tư: lần đầu sau 8 giây, sau đó theo chu kỳ làm mới giá
      U.$('#bellBtn').onclick = () => this.go('alerts'); Notify.badge();
      setTimeout(() => this.paperTick(true), 8000);
      setInterval(() => this.paperTick(), CFG.refreshSeconds * 1000);
      if (window.Sync) Sync.onChange = (keys) => this.onSync(keys);
    },

    /* ======================= TÀI KHOẢN ẢO · ROBOT · CẢNH BÁO ======================= */
    async paperTick(force) {
      if (DataAPI.demo || this._paperBusy) return;
      if (!force && !U.isTradingTime() && Date.now() - (this._paperAt || 0) < 60e3) return;
      this._paperBusy = true; this._paperAt = Date.now();
      try {
        if (!TD.days.length || force) { TD.set(await MD.daily('VNINDEX', { minFresh: 30 })); }
        Paper.ensureDefaults(); SetupsUI.auto(this); PicksUI.auto(this);
        await Notify.refreshHeld(); await Notify.refreshDecisions(this);
        Notify.paperEvents(this, await Paper.tick(this, { force }));
        Notify.checkHoldings(this); Notify.reminders(this);
        this.renderPaper();
      } catch (e) { console.warn('paperTick', e); } finally { this._paperBusy = false; }
    },
    renderPaper() { if (this.panels && this.panels.tab === 'paper') this.panels.render(); },
    renderPicks() { if (this.panels && this.panels.tab === 'picks') this.panels.render(); },
    renderAlerts() { if (this.panels && this.panels.tab === 'alerts') this.panels.render(); Notify.badge(); },
    paperFromDecision(hz) {
      const d = this.decision; const h = d && d.horizons[hz]; if (!h) return;
      PaperUI.orderDialog(this, { sym: this.state.symbol, side: 'buy', hz, plan: h.plan, weight: h.size ? h.size.weight : null, source: `Hội đồng Agent ${h.abbr} ${h.action}` });
    },
    // dữ liệu vừa đổi từ thiết bị khác (đồng bộ qua server.py)
    onSync(keys) {
      if (keys.includes('state')) { const s = U.store.get('state', {}); ['watchlist', 'risk', 'alerts'].forEach((k) => { if (s[k]) this.state[k] = s[k]; }); this.sidebar.render(); }
      if (keys.includes('tuned')) this.recomputeDecision();
      if (keys.includes('paper')) this.renderPaper();
      if (keys.includes('picks')) this.renderPicks();
      if (keys.includes('alertLog')) this.renderAlerts();
    },

    saveState() { U.store.set('state', this.state); },
    saveIndicators() { this.saveState(); },

    /* ======================= THANH TIÊU ĐỀ ======================= */
    bindHeader() {
      U.$('#themeBtn').onclick = () => {
        this.state.theme = this.state.theme === 'dark' ? 'light' : 'dark';
        document.documentElement.dataset.theme = this.state.theme; this.saveState();
        U.$('#themeBtn').innerHTML = U.icon(this.state.theme === 'dark' ? 'moon' : 'sun', 17);
        this.chart.applyTheme(); this.chart.drawings.redraw();
      };
      U.$('#themeBtn').innerHTML = U.icon(this.state.theme === 'dark' ? 'moon' : 'sun', 17);
      U.$('#menuBtn').onclick = () => this.toggleDrawer(true);
      U.$('#drawer').addEventListener('click', (e) => {
        if (e.target.id === 'drawer' || e.target.closest('[data-close]')) return this.toggleDrawer(false);
        const it = e.target.closest('[data-go]'); if (!it) return;
        this.toggleDrawer(false); this.go(it.dataset.go);
      });
      U.$('#exportBtn').onclick = (e) => this.exportMenu(e.currentTarget);
      U.$('#importBtn').onclick = () => U.$('#importFile').click();
      U.$('#importFile').onchange = (e) => this.importConfig(e.target.files[0]);
      U.$('#demoBanner').onclick = () => this.help();

      // ô tìm mã
      const inp = U.$('#search'), box = U.$('#suggest');
      let sel = -1, items = [];
      const show = async () => {
        const q = inp.value.trim(); if (!q) { box.classList.add('hidden'); return; }
        items = await DataAPI.search(q); sel = items.length ? 0 : -1;
        box.innerHTML = items.map((x, k) => `<div class="sg ${k === sel ? 'on' : ''}" data-sym="${U.esc(x.s)}"><b>${U.esc(x.s)}</b><span>${U.esc(x.n || '')}</span><small>${U.esc(x.e || '')}</small></div>`).join('')
          || `<div class="sg" data-sym="${U.esc(q.toUpperCase())}"><b>${U.esc(q.toUpperCase())}</b><span>Mở mã này</span></div>`;
        box.classList.remove('hidden');
      };
      const pick = (s) => { inp.value = ''; box.classList.add('hidden'); inp.blur(); this.openSymbol(s); };
      inp.addEventListener('input', U.debounce(show, 120));
      inp.addEventListener('focus', show);
      inp.addEventListener('blur', () => setTimeout(() => box.classList.add('hidden'), 180));
      inp.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault(); if (!items.length) return;
          sel = (sel + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
          U.$$('.sg', box).forEach((d, k) => d.classList.toggle('on', k === sel));
        } else if (e.key === 'Enter') { const s = sel >= 0 && items[sel] ? items[sel].s : inp.value.trim().toUpperCase(); if (s) pick(s); }
        else if (e.key === 'Escape') { inp.value = ''; box.classList.add('hidden'); inp.blur(); }
      });
      box.addEventListener('mousedown', (e) => { const d = e.target.closest('[data-sym]'); if (d) { e.preventDefault(); pick(d.dataset.sym); } });
      U.$('#searchGo').onclick = () => { const s = inp.value.trim().toUpperCase(); if (s) pick(s); else inp.focus(); };
      // gõ chữ ở bất kỳ đâu để tìm mã
      document.addEventListener('keydown', (e) => {
        const tag = (document.activeElement && document.activeElement.tagName) || '';
        if (/INPUT|TEXTAREA|SELECT/.test(tag) || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('.modal-bg')) return;
        if (/^[a-zA-Z0-9]$/.test(e.key)) { inp.focus(); inp.value = e.key.toUpperCase(); e.preventDefault(); show(); }
      });
      // băng giá
      U.$('#tape').addEventListener('click', (e) => { const t = e.target.closest('[data-sym]'); if (t) this.openSymbol(t.dataset.sym); });
      // menu cấp trên 4 nhóm: Thị trường · Mã · Danh mục · Công cụ
      const tn = U.$('#topNav'); if (tn) tn.onclick = (e) => { const b = e.target.closest('[data-grp]'); if (!b) return; this.panels.openGroup(b.dataset.grp); U.$('#analysis').scrollIntoView({ behavior: 'smooth' }); };
    },

    toggleDrawer(open) { U.$('#drawer').classList.toggle('hidden', !open); },
    go(where) {
      if (where === 'tech') window.scrollTo({ top: 0, behavior: 'smooth' });
      else if (['scan', 'overview', 'wave', 'context', 'robots', 'council', 'review', 'picks', 'paper', 'alerts', 'board'].includes(where)) {
        this.panels.tab = where; U.store.set('panelTabV2', where); this.panels.render(); U.$('#analysis').scrollIntoView({ behavior: 'smooth' });
      } else if (['decision', 'info', 'levels', 'events', 'watch', 'notes'].includes(where)) { this.sidebar.tab = where; this.sidebar.open = true; this.sidebar.render(); }
      else if (where === 'risk') DecisionUI.settings(this);
      else if (where === 'indicators') this.openIndicators();
      else if (where === 'help') this.help();
    },

    /* ======================= BĂNG GIÁ ======================= */
    async refreshTape() {
      const syms = [...CFG.tapeIndices.map((x) => x.symbol), ...this.state.watchlist];
      try { this.tapeQuotes = await DataAPI.quotes(syms); } catch (e) { this.tapeQuotes = this.tapeQuotes || {}; }
      this.sidebar.quotes = this.tapeQuotes; if (this.sidebar.tab === 'watch' && this.sidebar.open) this.sidebar.render();
      this.renderTape();
    },
    renderTape() {
      const q = this.tapeQuotes || {};
      const item = (sym, label) => {
        const x = q[sym]; const c = x ? U.cls(x.change) : '';
        return `<span class="tp" data-sym="${sym}"><b>${U.esc(label)}:</b> <span class="${c}">${x ? U.price(x.close, sym) : '…'}${x ? ` (${U.signed(x.change, U.isIndex(sym) ? 2 : 0)} / ${U.pct(x.pct)})` : ''}</span></span>`;
      };
      const html = [...CFG.tapeIndices.map((x) => item(x.symbol, x.label)), ...this.state.watchlist.map((s) => item(s, s))].join('');
      U.$('#tape .tape-track').innerHTML = html + html; // nhân đôi để chạy vòng liên tục
    },
    renderMarket() {
      const open = U.isTradingTime();
      U.$('#mktStatus').innerHTML = `<i class="${open ? 'live' : ''}"></i>${open ? 'Đang giao dịch' : 'Ngoài giờ GD'}${this.lastUpdate ? ` · ${U.hhmm(this.lastUpdate)}` : ''}`;
    },

    /* ======================= TAB MÃ ======================= */
    renderTabs() {
      const st = this.state;
      U.$('#tabsBar').innerHTML = st.tabs.map((s) => `<div class="stab ${s === st.symbol ? 'on' : ''}" data-tab="${s}" title="Xem ${s}"><span>${s}</span><button data-close="${s}" title="Đóng tab ${s}">×</button></div>`).join('')
        + '<button class="stab add" data-add title="Thêm tab mới: bấm rồi gõ mã">+</button>';
      U.$('#tabsBar').onclick = (e) => {
        const c = e.target.closest('[data-close]');
        if (c) { e.stopPropagation(); return this.closeTab(c.dataset.close); }
        if (e.target.closest('[data-add]')) { U.$('#search').focus(); return; }
        const t = e.target.closest('[data-tab]'); if (t) this.openSymbol(t.dataset.tab);
      };
      U.$('#symInput').value = st.symbol;
    },
    closeTab(s) {
      const st = this.state; if (st.tabs.length <= 1) return;
      const k = st.tabs.indexOf(s); st.tabs = st.tabs.filter((x) => x !== s);
      if (st.symbol === s) this.openSymbol(st.tabs[Math.max(0, k - 1)]); else { this.saveState(); this.renderTabs(); }
    },
    openSymbol(sym) {
      sym = String(sym || '').trim().toUpperCase(); if (!sym) return;
      const st = this.state;
      if (!st.tabs.includes(sym)) { st.tabs.push(sym); if (st.tabs.length > 12) st.tabs.shift(); }
      st.symbol = sym; this.saveState(); this.renderTabs(); this.loadSymbol();
    },

    /* ======================= NẠP DỮ LIỆU ======================= */
    async loadSymbol() {
      const st = this.state; const sym = st.symbol, res = st.res; const my = ++this.token;
      U.$('#loading').classList.remove('hidden');
      this.decision = null; this.decisionBusy = true; this.extra = null; DecisionUI.strip(this);
      this.fa = U.isIndex(sym) ? null : FA.peek(sym); this.faEval = null; this.faProfile = null; this.faLoading = true;
      try {
        const [bars, info] = await Promise.all([DataAPI.candles(sym, res), DataAPI.stockInfo(sym).catch(() => null)]);
        if (my !== this.token) return;
        if (!bars.length) { U.toast(`Không có dữ liệu cho mã ${sym} (khung ${res})`, 'warn'); }
        this.info = info;
        this.chart.load(sym, res, bars, { exchange: info ? info.floor : U.isIndex(sym) ? 'INDEX' : '' });
        this.lastUpdate = Date.now() / 1000 + 7 * 3600; this.renderMarket();
        U.toast(`Đã nạp ${bars.length} nến ${sym} · khung ${RES_LIST.find((r) => r[0] === res)[1]}`, 'ok', 1800);
        // dữ liệu bổ sung cho phần phân tích
        const daily = res === 'D' ? bars : await DataAPI.candles(sym, 'D').catch(() => []);
        if (my !== this.token) return;
        const base = { symbol: sym, daily, info };
        this.panels.setData(base); this.sidebar.setData(base);
        const isIdx = U.isIndex(sym);
        const [quote, foreign, ratios, profile, events, index, pe, pb] = await Promise.all([
          DataAPI.quote(sym).catch(() => null), isIdx ? [] : DataAPI.foreign(sym, 30).catch(() => []),
          isIdx ? null : DataAPI.ratios(sym).catch(() => null), isIdx ? null : DataAPI.profile(sym).catch(() => null),
          isIdx ? [] : DataAPI.events(sym).catch(() => []), DataAPI.candles('VNINDEX', 'D', { ttl: 600 }).catch(() => []),
          isIdx ? [] : DataAPI.ratioHistory(sym, 'PRICE_TO_EARNINGS').catch(() => []), isIdx ? [] : DataAPI.ratioHistory(sym, 'PRICE_TO_BOOK').catch(() => []),
        ]);
        if (my !== this.token) return;
        this.extra = { ...base, quote, foreign, ratios, profile, events, index, pe, pb };
        this.recomputeDecision();
        this.panels.setData(this.extra); this.sidebar.setData(this.extra);
        this.loadFA(sym, my);
      } catch (e) {
        console.error(e);
        if (my === this.token) { U.toast('Lỗi tải dữ liệu: ' + e.message, 'err', 5000); this.decisionBusy = false; DecisionUI.strip(this); }
      } finally { if (my === this.token) U.$('#loading').classList.add('hidden'); }
    },

    // cơ bản doanh nghiệp (fundamentals.js): tải nền, xong thì chấm lại cổng khuyến nghị
    async loadFA(sym, my) {
      if (U.isIndex(sym)) { this.faLoading = false; return; }
      const f = await FA.get(sym).catch(() => null);
      if (my !== this.token) return;
      this.fa = f; this.faLoading = false; this.recomputeDecision();
      if (this.panels.tab === 'fa') this.panels.render();
    },
    evalFA() {
      const ex = this.extra; const sym = this.state.symbol;
      this.faEval = this.fa && ex && ex.symbol === sym ? FA.evaluate(this.fa, { bars: ex.daily, index: ex.index, foreignNet: (ex.foreign || []).reduce((a, x) => a + (x.netVal || 0), 0) || null }) : null;
      if (this.faEval) FA.ev[sym] = this.faEval;
    },

    /* ======================= HỘI ĐỒNG AGENT ======================= */
    recomputeDecision() {
      const ex = this.extra; const sym = this.state.symbol;
      this.decisionBusy = false;
      if (!ex || ex.symbol !== sym || !ex.daily || ex.daily.length < 60) { this.decision = null; this.applyDecision(); return; }
      try { this.evalFA(); } catch (e) { console.warn('FA', e); }
      if (DataAPI.demo) { this.decision = null; this.decisionLocked = true; this.applyDecision(); return; } // không khuyến nghị trên giá giả
      this.decisionLocked = false;
      try {
        const t0 = performance.now();
        this.decision = Agents.decide(ex.daily, { index: ex.index, pe: ex.pe, pb: ex.pb, foreign: ex.foreign, risk: this.state.risk, isIndex: U.isIndex(sym), tplus: (this.state.signals || {}).tplus, tuned: Optimizer.get(), symbol: sym });
        if (this.decision && !U.isIndex(sym)) try { this.decision.gate = Setups.gate(this.decision, Setups.scan(ex.daily, ex.index), ex.index, this, sym, this.faEval); } catch (e) { console.warn('gate', e); }
        this.decisionMs = performance.now() - t0;
        // phiên chưa đóng cửa: nến ngày cuối đang chạy -> tín hiệu chỉ là tạm tính
        const lastT = ex.daily[ex.daily.length - 1].time;
        if (this.decision) this.decision.tentative = U.isTradingTime() && U.date(lastT) === U.date(Date.now() / 1000 + 7 * 3600);
      } catch (e) { console.error('Agents', e); this.decision = null; }
      this.applyDecision();
      DecisionUI.Alerts.check(this, sym, this.decision, true);
      // sổ khuyến nghị: chấm kết quả cũ rồi ghi khuyến nghị mới của mã đang xem
      try { Journal.evaluate(sym, ex.daily, this.state.risk); Journal.log(sym, this.decision); } catch (e) { console.warn('journal', e); }
      this.renderReview();
    },
    renderReview() { if (this.panels && this.panels.tab === 'review') this.panels.render(); },
    applyDecision() {
      const d = this.decision, st = this.state;
      DecisionUI.strip(this);
      const h = d && st.plan !== 'none' ? d.horizons[st.plan] : null;
      this.chart.setPlan(h ? { ...h.plan, abbr: h.abbr, label: h.label, color: h.color, action: h.action, cls: h.cls, score100: h.score100, weight: h.size ? h.size.weight : 0, shares: h.size ? h.size.shares : 0 } : null);
      const marks = [];
      if (h && st.consMarks && st.res === 'D' && h.bt && this.extra) {
        for (const e of h.bt.events) { const b = this.extra.daily[e.i]; if (b) marks.push({ time: b.time, type: e.type, label: e.label, color: h.color, stop: e.label.startsWith('CẮT') }); }
      }
      this.chart.setExtraMarkers(marks);
      if (st.indicators.some((x) => x.id === 'consensus')) this.chart.computeAll();
      if (this.sidebar.tab === 'decision' && this.sidebar.open) this.sidebar.render();
      if (this.panels.tab === 'council') this.panels.render();
    },
    setPlanHorizon(k) {
      const st = this.state;
      if (k === 'none') { if (st.plan !== 'none') this.lastPlan = st.plan; st.plan = 'none'; }
      else { st.plan = k; this.sideHz = k; }
      this.saveState(); this.applyDecision();
    },
    // Theo dõi các mã trong danh mục: hội đồng agent (chế độ nhanh) + cảnh báo khi hành động thay đổi
    async monitorWatchlist() {
      const al = this.state.alerts || {}; if (al.watch === false || this._wlBusy) return;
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
            const [pe, pb] = U.isIndex(s) ? [[], []] : await Promise.all([DataAPI.ratioHistory(s, 'PRICE_TO_EARNINGS').catch(() => []), DataAPI.ratioHistory(s, 'PRICE_TO_BOOK').catch(() => [])]);
            const d = Agents.decide(bars, { index: idx, pe, pb, light: true, risk: this.state.risk, isIndex: U.isIndex(s), tuned: Optimizer.get(), symbol: s });
            this.wlDec[s] = d;
            const fe = U.isIndex(s) || DataAPI.demo ? null : await FA.get(s).then((f) => (f ? FA.evaluate(f, { bars, index: idx }) : null)).catch(() => null);
            if (fe) FA.ev[s] = fe;
            try { if (d && !U.isIndex(s)) { d.gate = Setups.gate(d, Setups.scan(bars, idx), idx, this, s, fe); Notify.setupAlerts(this, s, d); } } catch (e) { /* */ }
            try { Journal.evaluate(s, bars, this.state.risk); if (d && !DataAPI.demo) Journal.log(s, { ...d, tentative: U.isTradingTime() && U.date(bars[bars.length - 1].time) === U.date(Date.now() / 1000 + 7 * 3600) }); } catch (e) { /* */ }
            if (s !== this.state.symbol) DecisionUI.Alerts.check(this, s, d, false);
          } catch (e) { /* bỏ qua mã lỗi */ }
        }
      } finally { this._wlBusy = false; }
      if (this.sidebar.tab === 'watch' && this.sidebar.open) this.sidebar.render();
    },
    applyPreset(key) {
      const p = PRESETS[key]; if (!p) return;
      const st = this.state;
      st.indicators = p.indicators.map((x) => ({ uid: U.uid(), id: x.id, params: U.clone(x.params || IndicatorRegistry.get(x.id).defaults) }));
      st.signals = Object.fromEntries(p.signals.map((id) => [id, U.clone(Signals.get(id).params)]));
      st.plan = p.plan; st.range = p.range;
      this.saveState(); this.markSignals();
      U.toast('Đã áp dụng bố cục: ' + p.label, 'ok', 2000);
      if (st.res !== p.res) { st.res = p.res; this.saveState(); U.$$('#resSeg [data-res]').forEach((b) => b.classList.toggle('on', b.dataset.res === p.res)); this.loadSymbol(); }
      else { this.chart.rebuild(false); this.chart.setRange(p.range); this.applyDecision(); }
    },

    // Tự động cập nhật trong giờ giao dịch
    async tick() {
      if (!U.isTradingTime() || document.hidden) return;
      const st = this.state; const bars = this.chart.bars; if (!bars.length) return;
      const sym = st.symbol, res = st.res, my = this.token;
      const last = bars[bars.length - 1];
      const intraday = !['D', 'W', 'M'].includes(res);
      const from = res === 'D' ? last.time - 3 * 86400 : intraday ? last.time - 7 * 3600 - 3600 : last.time;
      try {
        const fresh = await DataAPI.candles(sym, res, { from });
        if (my !== this.token || !fresh.length) return;
        const keep = bars.filter((b) => b.time < fresh[0].time);
        this.chart.update(keep.concat(fresh));
        this.lastUpdate = Date.now() / 1000 + 7 * 3600; this.renderMarket();
        const quote = await DataAPI.quote(sym).catch(() => null);
        if (this.extra && my === this.token) {
          this.extra.quote = quote || this.extra.quote;
          if (res === 'D') this.extra.daily = this.chart.bars;
          else if (this.extra.daily && this.extra.daily.length) {
            const dl = this.extra.daily; const f = await DataAPI.candles(sym, 'D', { from: dl[dl.length - 1].time - 3 * 86400 }).catch(() => []);
            if (f.length && my === this.token) this.extra.daily = dl.filter((b) => b.time < f[0].time).concat(f);
          }
          this.recomputeDecision();
          if (this.panels.tab !== 'scan') this.panels.setData(this.extra);
          this.sidebar.setData(this.extra);
        }
      } catch (e) { /* lỗi tạm thời, bỏ qua */ }
    },

    /* ======================= THANH CÔNG CỤ ======================= */
    buildToolbar() {
      const st = this.state;
      U.$('#resSeg').innerHTML = RES_LIST.map(([v, l, t]) => `<button data-res="${v}" title="${t}" class="${st.res === v ? 'on' : ''}">${l}</button>`).join('');
      U.$('#resSeg').onclick = (e) => { const b = e.target.closest('[data-res]'); if (b) this.setRes(b.dataset.res); };
      // loại biểu đồ
      const tBtn = U.$('#typeBtn'), tMenu = U.$('#typeMenu');
      const setTypeLabel = () => { tBtn.innerHTML = `${U.icon('candle', 13)} ${TYPES.find((x) => x[0] === st.chartType)[1]} ${U.icon('chevDown', 11)}`; };
      setTypeLabel();
      tMenu.innerHTML = TYPES.map(([v, l]) => `<button data-type="${v}">${l}</button>`).join('');
      tBtn.onclick = (e) => { e.stopPropagation(); tMenu.classList.toggle('hidden'); };
      tMenu.onclick = (e) => { const b = e.target.closest('[data-type]'); if (!b) return; st.chartType = b.dataset.type; this.saveState(); setTypeLabel(); tMenu.classList.add('hidden'); this.chart.setChartType(st.chartType); };
      document.addEventListener('click', () => tMenu.classList.add('hidden'));
      // bố cục mẫu
      const pBtn = U.$('#presetBtn'), pMenu = U.$('#presetMenu');
      pBtn.innerHTML = `${U.icon('layers', 13)} Bố cục ${U.icon('chevDown', 11)}`;
      pMenu.innerHTML = Object.entries(PRESETS).map(([k, p]) => `<button data-preset="${k}">${p.label}</button>`).join('');
      pBtn.onclick = (e) => { e.stopPropagation(); pMenu.classList.toggle('hidden'); };
      pMenu.onclick = (e) => { const b = e.target.closest('[data-preset]'); if (b) { pMenu.classList.add('hidden'); this.applyPreset(b.dataset.preset); } };
      document.addEventListener('click', () => pMenu.classList.add('hidden'));
      // dải quyết định của Hội đồng Agent
      const ds = U.$('#decStrip');
      ds.addEventListener('click', (e) => {
        const hz = e.target.closest('[data-hz]');
        if (hz) { this.setPlanHorizon(hz.dataset.hz); this.sidebar.tab = 'decision'; this.sidebar.open = true; this.sideHz = hz.dataset.hz; this.sidebar.render(); return; }
        const a = e.target.closest('[data-ds]'); if (!a) return;
        if (a.dataset.ds === 'settings') DecisionUI.settings(this);
        if (a.dataset.ds === 'toggle') this.setPlanHorizon(st.plan === 'none' ? (this.lastPlan || (this.decision && this.decision.best) || 'medium') : 'none');
      });
      ds.addEventListener('change', (e) => { if (e.target.matches('[data-ds="marks"]')) { st.consMarks = e.target.checked; this.saveState(); this.applyDecision(); } });
      // ô mã trên thanh công cụ
      const si = U.$('#symInput');
      si.addEventListener('keydown', (e) => { if (e.key === 'Enter') this.openSymbol(si.value); });
      U.$('#symGo').onclick = () => this.openSymbol(si.value);
      U.$('#compareBtn').onclick = () => this.compareDialog();
      U.$('#fxBtn').onclick = () => this.openIndicators();
      U.$('#crossBtn').onclick = () => this.toggleSignal('cross');
      U.$('#undoBtn').onclick = () => this.chart.drawings.undo();
      U.$('#redoBtn').onclick = () => this.chart.drawings.redo();
      U.$('#shotBtn').onclick = () => this.saveScreenshot();
      U.$('#fullBtn').onclick = () => {
        const el = U.$('#techCard');
        if (document.fullscreenElement) document.exitFullscreen(); else if (el.requestFullscreen) el.requestFullscreen().catch(() => U.toast('Trình duyệt không cho phép toàn màn hình', 'warn'));
      };
      // hàng nút tín hiệu robot
      U.$('#signalRow').innerHTML = Signals.list.filter((s) => s.button).map((s) => `<button class="sig-btn" data-sig="${s.id}" title="${U.esc(s.name)}: ${U.esc(s.desc)}">${U.icon('zap', 12)} ${s.button}</button>`).join('')
        + '<span class="grow"></span><span class="muted small">Bấm để hiện/ẩn mũi tên tín hiệu · chuột phải để chỉnh tham số</span>';
      U.$('#signalRow').onclick = (e) => { const b = e.target.closest('[data-sig]'); if (b) this.toggleSignal(b.dataset.sig); };
      U.$('#signalRow').oncontextmenu = (e) => { const b = e.target.closest('[data-sig]'); if (b) { e.preventDefault(); this.openSignalSettings(b.dataset.sig); } };
      // công cụ vẽ
      U.$('#drawTools').innerHTML = DRAW_TOOLS.map(([id, ic, t]) => `<button data-tool="${id}" title="${t}">${U.icon(ic, 16)}</button>`).join('')
        + '<span class="sep"></span>'
        + `<button data-tool-act="lock" title="Khoá tất cả nét vẽ">${U.icon('unlock', 16)}</button><button data-tool-act="del" title="Xoá nét đang chọn (Delete) hoặc xoá tất cả">${U.icon('trash', 16)}</button>`;
      U.$('#drawTools').onclick = (e) => {
        const t = e.target.closest('[data-tool]');
        if (t) { this.chart.drawings.setTool(t.dataset.tool); return; }
        const a = e.target.closest('[data-tool-act]'); if (!a) return;
        if (a.dataset.toolAct === 'lock') { const on = this.chart.drawings.toggleLock(); a.innerHTML = U.icon(on ? 'lock' : 'unlock', 16); a.classList.toggle('on', on); U.toast(on ? 'Đã khoá nét vẽ' : 'Đã mở khoá nét vẽ', 'info', 1500); }
        if (a.dataset.toolAct === 'del') this.chart.drawings.remove();
      };
      this.onDrawTool('cursor');
      // khoảng thời gian & thang giá
      U.$('#rangeSeg').innerHTML = RANGES.map(([k, t]) => `<button data-range="${k}" title="${t}">${k === 'all' ? 'Tất cả' : k}</button>`).join('');
      U.$('#rangeSeg').onclick = (e) => { const b = e.target.closest('[data-range]'); if (b) this.chart.setRange(b.dataset.range); };
      U.$('#scaleBtns').onclick = (e) => {
        const b = e.target.closest('[data-scale]'); if (!b) return;
        const k = b.dataset.scale;
        if (k === 'pct') { st.scalePct = !st.scalePct; if (st.scalePct) st.scaleLog = false; }
        if (k === 'log') { st.scaleLog = !st.scaleLog; if (st.scaleLog) st.scalePct = false; }
        if (k === 'auto') st.scaleAuto = !(st.scaleAuto !== false);
        this.saveState(); this.markScale(); this.chart.updatePriceMode();
      };
      this.markScale();
      this.markSignals();
      document.addEventListener('fullscreenchange', () => setTimeout(() => this.chart.drawings.resize(), 120));
    },
    markScale() {
      const st = this.state;
      U.$$('#scaleBtns [data-scale]').forEach((b) => b.classList.toggle('on', b.dataset.scale === 'pct' ? st.scalePct : b.dataset.scale === 'log' ? st.scaleLog : st.scaleAuto !== false));
    },
    markRange(key) { U.$$('#rangeSeg [data-range]').forEach((b) => b.classList.toggle('on', b.dataset.range === key)); },
    markSignals() {
      const on = this.state.signals || {};
      U.$$('#signalRow [data-sig]').forEach((b) => b.classList.toggle('on', !!on[b.dataset.sig]));
      U.$('#crossBtn').classList.toggle('on', !!on.cross);
      U.$('#fxCount').textContent = this.state.indicators.length + Object.keys(on).length;
    },
    onDrawTool(t) { U.$$('#drawTools [data-tool]').forEach((b) => b.classList.toggle('on', b.dataset.tool === t)); },

    setRes(res) {
      if (res === this.state.res) return;
      this.state.res = res; this.state.range = res === 'D' ? '6t' : 'all';
      this.saveState();
      U.$$('#resSeg [data-res]').forEach((b) => b.classList.toggle('on', b.dataset.res === res));
      this.loadSymbol();
    },

    /* ======================= CHỈ BÁO ======================= */
    addIndicator(id, params) {
      const def = IndicatorRegistry.get(id); if (!def) return;
      const ind = { uid: U.uid(), id, params: U.clone(params || def.defaults) };
      // khung riêng thêm vào cuối; đường đè thêm vào đầu danh sách
      this.state.indicators.push(ind);
      this.afterIndicatorsChange();
      return ind;
    },
    removeIndicator(uid) { this.state.indicators = this.state.indicators.filter((x) => x.uid !== uid); this.afterIndicatorsChange(); },
    toggleIndicator(id, params) {
      const ex = this.state.indicators.find((x) => x.id === id);
      if (ex) this.removeIndicator(ex.uid); else this.addIndicator(id, params);
    },
    moveIndicator(uid, dir) {
      const panes = this.state.indicators.filter((x) => IndicatorRegistry.get(x.id).place === 'pane');
      const k = panes.findIndex((x) => x.uid === uid); const j = k + dir;
      if (k < 0 || j < 0 || j >= panes.length) return;
      const all = this.state.indicators; const a = all.indexOf(panes[k]), b = all.indexOf(panes[j]);
      [all[a], all[b]] = [all[b], all[a]];
      this.afterIndicatorsChange();
    },
    updateIndicatorParams(uid, params) {
      const ind = this.state.indicators.find((x) => x.uid === uid); if (!ind) return;
      ind.params = params; this.saveState();
      this.chart.computeAll();
    },
    afterIndicatorsChange() { this.saveState(); this.chart.rebuild(true); this.markSignals(); if (this._indModal) this._indModal.refresh(); },

    toggleSignal(id) {
      const s = this.state.signals || (this.state.signals = {});
      if (s[id]) delete s[id]; else s[id] = U.clone(Signals.get(id).params);
      this.saveState(); this.chart.computeSignals(); this.markSignals();
      if (this._indModal) this._indModal.refresh();
    },

    // Hộp thoại "Các chỉ báo & Chiến lược"
    openIndicators() {
      const R = IndicatorRegistry; const st = this.state;
      let cat = 'all', q = '';
      const items = () => [
        ...R.list.map((d) => ({ kind: 'ind', id: d.id, short: d.short, name: d.name, desc: d.desc, cat: d.cat, on: st.indicators.some((x) => x.id === d.id) })),
        ...Signals.list.map((s) => ({ kind: 'sig', id: s.id, short: s.short, name: s.name, desc: s.desc, cat: 'robot', on: !!(st.signals || {})[s.id] })),
      ];
      const body = U.h('<div class="ind-modal"></div>');
      const draw = () => {
        const all = items();
        const norm = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
        const filtered = all.filter((x) => (cat === 'all' || (cat === 'on' ? x.on : x.cat === cat)) && (!q || norm(x.name + ' ' + x.short + ' ' + x.desc).includes(norm(q))));
        const chips = [['all', `Tất cả (${all.length})`], ['on', `⭐ Đang bật (${all.filter((x) => x.on).length})`],
          ...Object.entries(R.CATS).map(([k, v]) => [k, `${v.icon} ${v.label} (${all.filter((x) => x.cat === k).length})`])];
        body.innerHTML = `
          <div class="ind-search">${U.icon('search', 15)}<input class="input" placeholder="Tìm chỉ báo (vd: EMA, Ichimoku, RSI, MCDX, BB, MFI, OBV, ATR…)" value="${U.esc(q)}"></div>
          <div class="chips">${chips.map(([k, l]) => `<button data-cat="${k}" class="${cat === k ? 'on' : ''}">${l}</button>`).join('')}</div>
          <div class="ind-list">${filtered.map((x) => {
            const inst = x.kind === 'ind' ? st.indicators.find((i) => i.id === x.id) : null;
            return `<div class="ind-item ${x.on ? 'on' : ''}">
              <div class="ind-badge">${U.esc(x.short)}</div>
              <div class="ind-main">
                <div class="ind-name">${U.esc(x.name)} <span class="tag">${R.CATS[x.cat].label}</span>${x.on ? ' <span class="tag on">Đang bật</span>' : ''}</div>
                <div class="ind-desc">${U.esc(x.desc)}</div>
                ${x.id === 'ma' && inst ? '<div class="ma-slot"></div>' : ''}
              </div>
              <div class="ind-act">
                ${x.on ? `<button class="btn sm ghost" data-set="${x.kind}:${x.kind === 'ind' ? inst.uid : x.id}" title="Cài đặt thông số">${U.icon('sliders', 13)}</button>` : ''}
                <button class="btn sm ${x.on ? 'danger' : 'primary'}" data-toggle="${x.kind}:${x.id}">${x.on ? '✕ Tắt' : '+ Bật'}</button>
              </div></div>`;
          }).join('') || '<div class="empty">Không tìm thấy chỉ báo phù hợp</div>'}</div>`;
        const slot = U.$('.ma-slot', body);
        if (slot) { const inst = st.indicators.find((i) => i.id === 'ma'); slot.appendChild(this.maEditor(inst)); }
        const si = U.$('.ind-search input', body);
        si.oninput = () => { q = si.value; const pos = si.selectionStart; draw(); const n = U.$('.ind-search input', body); n.focus(); n.setSelectionRange(pos, pos); };
        m.foot.querySelector('.cnt').textContent = `Đang kích hoạt: ${st.indicators.length + Object.keys(st.signals || {}).length} chỉ báo & tín hiệu`;
      };
      const m = U.modal({
        title: `<span class="fx">fx</span> Chỉ báo, chỉ số và chiến lược`, badge: 'Mã nguồn mở · sửa được',
        subtitle: 'Bật/tắt và tuỳ chỉnh chỉ báo kỹ thuật, dòng tiền và robot tín hiệu', body, wide: true,
        footer: '<span class="cnt muted"></span><span class="grow"></span><button class="btn ghost" data-a="reset">↺ Khôi phục mặc định</button><button class="btn primary" data-a="close">Áp dụng & Đóng</button>',
        onClose: () => { this._indModal = null; },
      });
      body.addEventListener('click', (e) => {
        const c = e.target.closest('[data-cat]'); if (c) { cat = c.dataset.cat; draw(); return; }
        const t = e.target.closest('[data-toggle]');
        if (t) { const [k, id] = t.dataset.toggle.split(':'); if (k === 'ind') this.toggleIndicator(id); else this.toggleSignal(id); return; }
        const s = e.target.closest('[data-set]');
        if (s) { const [k, id] = s.dataset.set.split(':'); if (k === 'ind') this.openIndicatorSettings(id); else this.openSignalSettings(id); }
      });
      m.foot.onclick = async (e) => {
        const a = e.target.closest('[data-a]'); if (!a) return;
        if (a.dataset.a === 'close') m.close();
        if (a.dataset.a === 'reset' && await U.confirm('Đưa danh sách chỉ báo và tín hiệu về mặc định?')) {
          const d = defaultState(); st.indicators = d.indicators; st.signals = d.signals; this.afterIndicatorsChange(); this.chart.computeSignals(); this.markSignals();
        }
      };
      this._indModal = { refresh: draw };
      draw();
    },

    // Trình sửa danh sách đường MA
    maEditor(ind) {
      const wrap = U.h('<div class="ma-editor"></div>');
      const apply = U.debounce(() => this.updateIndicatorParams(ind.uid, ind.params), 150);
      const draw = () => {
        wrap.innerHTML = ind.params.lines.map((l, k) => `
          <div class="ma-row" data-k="${k}">
            <select class="input sm" data-f="type">${['SMA', 'EMA', 'WMA'].map((t) => `<option ${t === l.type ? 'selected' : ''}>${t}</option>`).join('')}</select>
            <span class="muted">Kỳ</span><input class="input sm num" type="number" min="2" max="500" data-f="period" value="${l.period}">
            <span class="quick">${[10, 20, 50, 100, 200].map((p) => `<button data-p="${p}" class="${+l.period === p ? 'on' : ''}">${p}</button>`).join('')}</span>
            <input type="color" data-f="color" value="${l.color}">
            <button class="btn xs ghost" data-only title="Chỉ giữ đường này">Chỉ 1 đường</button>
            <button class="icon-btn xs" data-del title="Xoá đường">${U.icon('x', 12)}</button>
          </div>`).join('') + `<div class="ma-foot"><button class="btn xs primary" data-add>+ Thêm MA</button><button class="btn xs ghost" data-def>Mặc định</button><span class="muted">${ind.params.lines.length} đường MA</span></div>`;
      };
      wrap.addEventListener('input', (e) => {
        const r = e.target.closest('.ma-row'); if (!r) return; const l = ind.params.lines[+r.dataset.k];
        const f = e.target.dataset.f; if (!f) return;
        l[f] = f === 'period' ? Math.max(2, Math.min(500, +e.target.value || 2)) : e.target.value; apply();
      });
      wrap.addEventListener('click', (e) => {
        const r = e.target.closest('.ma-row'); const L = ind.params.lines;
        if (e.target.closest('[data-add]')) { L.push({ type: 'SMA', period: 100, color: CFG.maPalette[L.length % CFG.maPalette.length] }); }
        else if (e.target.closest('[data-def]')) { ind.params = U.clone(IndicatorRegistry.get('ma').defaults); }
        else if (r && e.target.closest('[data-del]')) { if (L.length > 1) L.splice(+r.dataset.k, 1); else return this.removeIndicator(ind.uid); }
        else if (r && e.target.closest('[data-only]')) { ind.params.lines = [L[+r.dataset.k]]; }
        else if (r && e.target.closest('[data-p]')) { L[+r.dataset.k].period = +e.target.closest('[data-p]').dataset.p; }
        else return;
        draw(); this.updateIndicatorParams(ind.uid, ind.params);
      });
      draw();
      return wrap;
    },

    // Hộp cài đặt thông số 1 chỉ báo
    openIndicatorSettings(uid) {
      const ind = this.state.indicators.find((x) => x.uid === uid); if (!ind) return;
      const def = IndicatorRegistry.get(ind.id);
      if (def.special === 'ma') {
        const m = U.modal({ title: 'Đường trung bình động (MA)', subtitle: 'Thêm, bớt, đổi loại và kỳ của từng đường', body: this.maEditor(ind), footer: '<button class="btn primary" data-a="ok">Xong</button>' });
        m.foot.onclick = () => m.close(); return;
      }
      this.paramDialog(def.title(ind.params), def.desc, def.schema || [], ind.params, def.defaults, (p) => { ind.params = p; this.saveState(); this.chart.computeAll(); });
    },
    openSignalSettings(id) {
      const s = Signals.get(id); const st = this.state;
      const cur = (st.signals || {})[id] || U.clone(s.params);
      this.paramDialog(s.name, s.desc, s.schema, cur, s.params, (p) => { st.signals = st.signals || {}; st.signals[id] = p; this.saveState(); this.chart.computeSignals(); this.markSignals(); if (this.panels.tab === 'robots') this.panels.render(); });
    },
    paramDialog(title, desc, schema, params, defaults, onSave) {
      if (!schema.length) { U.toast('Chỉ báo này không có thông số để chỉnh', 'info'); return; }
      const body = `<p class="muted">${U.esc(desc)}</p><div class="form-grid">${schema.map((f) => `<label>${U.esc(f.label)}<input class="input" type="number" step="${f.step || 1}" data-k="${f.k}" value="${params[f.k] ?? defaults[f.k]}"></label>`).join('')}</div>`;
      const m = U.modal({ title: 'Cài đặt: ' + U.esc(title), body, footer: '<button class="btn ghost" data-a="def">Mặc định</button><span class="grow"></span><button class="btn ghost" data-a="no">Huỷ</button><button class="btn primary" data-a="ok">Lưu</button>' });
      m.foot.onclick = (e) => {
        const a = e.target.closest('[data-a]'); if (!a) return;
        if (a.dataset.a === 'def') { U.$$('[data-k]', m.body).forEach((i) => { i.value = defaults[i.dataset.k]; }); return; }
        if (a.dataset.a === 'ok') { const p = { ...params }; U.$$('[data-k]', m.body).forEach((i) => { p[i.dataset.k] = +i.value; }); onSave(p); }
        m.close();
      };
    },

    /* ======================= SO SÁNH ======================= */
    async compareDialog() {
      const body = `<p class="muted">So sánh % tăng giảm của mã đang xem với mã cổ phiếu hoặc chỉ số khác (VD: VNINDEX, VN30, FPT). Thang giá tự chuyển sang %.</p>
        <input class="input" id="cmpInput" placeholder="Nhập mã, cách nhau bằng dấu phẩy">
        <div class="chips">${['VNINDEX', 'VN30', 'HNX', ...this.state.watchlist.slice(0, 6)].filter((s) => s !== this.state.symbol).map((s) => `<button data-c="${s}">${s}</button>`).join('')}</div>
        ${this.chart.compares.length ? `<p class="muted">Đang so sánh: ${this.chart.compares.map((c) => c.symbol).join(', ')} — <a href="#" data-clear>bỏ tất cả</a></p>` : ''}`;
      const m = U.modal({ title: `${U.icon('compare', 16)} So sánh mã`, body, footer: '<button class="btn ghost" data-a="no">Đóng</button><button class="btn primary" data-a="ok">So sánh</button>' });
      const add = async (list) => {
        m.close();
        for (const s of list) {
          if (s === this.state.symbol || this.chart.compares.some((c) => c.symbol === s)) continue;
          try { const b = await DataAPI.candles(s, this.state.res); if (b.length) this.chart.addCompare(s, b); else U.toast('Không có dữ liệu ' + s, 'warn'); } catch (e) { U.toast('Lỗi tải ' + s, 'err'); }
        }
      };
      m.body.onclick = (e) => {
        const c = e.target.closest('[data-c]'); if (c) add([c.dataset.c]);
        if (e.target.closest('[data-clear]')) { e.preventDefault(); [...this.chart.compares].forEach((x) => this.chart.removeCompare(x.symbol)); m.close(); }
      };
      const inp = U.$('#cmpInput', m.body); setTimeout(() => inp.focus(), 30);
      const go = () => add(inp.value.toUpperCase().split(/[\s,;]+/).filter(Boolean));
      inp.onkeydown = (e) => { if (e.key === 'Enter') go(); };
      m.foot.onclick = (e) => { const a = e.target.closest('[data-a]'); if (!a) return; if (a.dataset.a === 'ok') go(); else m.close(); };
    },

    /* ======================= XUẤT / NHẬP ======================= */
    exportMenu(btn) {
      const old = U.$('.pop-menu'); if (old) { old.remove(); return; }
      const r = btn.getBoundingClientRect();
      const menu = U.h(`<div class="pop-menu" style="top:${r.bottom + 6}px;right:${Math.max(8, window.innerWidth - r.right)}px">
        <button data-x="csv">${U.icon('file', 14)} Dữ liệu nến + chỉ báo (CSV, mở bằng Excel)</button>
        <button data-x="png">${U.icon('camera', 14)} Ảnh biểu đồ (PNG)</button>
        <button data-x="json">${U.icon('download', 14)} Sao lưu cấu hình, nét vẽ, ghi chú (JSON)</button></div>`);
      document.body.appendChild(menu);
      const close = () => { menu.remove(); document.removeEventListener('mousedown', out); };
      const out = (e) => { if (!menu.contains(e.target) && e.target !== btn) close(); };
      setTimeout(() => document.addEventListener('mousedown', out), 0);
      menu.onclick = (e) => {
        const b = e.target.closest('[data-x]'); if (!b) return; close();
        if (b.dataset.x === 'csv') this.exportCSV();
        if (b.dataset.x === 'png') this.saveScreenshot();
        if (b.dataset.x === 'json') this.exportConfig();
      };
    },
    exportCSV() {
      const cm = this.chart; const bars = cm.bars; if (!bars.length) return;
      const cols = [];
      [...cm.overlays, ...cm.panes].forEach((h) => (h.out && h.out.series || []).forEach((s) => { if (!s.hideLegend) cols.push({ name: `${h.def.short} ${s.label || s.key}`, vals: s.values }); }));
      const intraday = !['D', 'W', 'M'].includes(this.state.res);
      const head = ['Thời gian', 'Mở', 'Cao', 'Thấp', 'Đóng', 'Khối lượng', ...cols.map((c) => c.name)];
      const lines = bars.map((b, i) => [intraday ? U.dateTime(b.time) : U.date(b.time), b.open, b.high, b.low, b.close, b.volume, ...cols.map((c) => (c.vals[i] == null ? '' : +c.vals[i].toFixed(4)))].join(','));
      U.download(`${this.state.symbol}_${this.state.res}_${U.todayISO()}.csv`, '﻿' + [head.join(','), ...lines].join('\n'), 'text/csv;charset=utf-8');
      U.toast('Đã xuất file CSV', 'ok');
    },
    saveScreenshot() {
      try {
        const cv = this.chart.screenshot();
        cv.toBlob((b) => { U.download(`${this.state.symbol}_${this.state.res}_${U.todayISO()}.png`, b); U.toast('Đã lưu ảnh biểu đồ', 'ok'); });
      } catch (e) { U.toast('Không chụp được ảnh: ' + e.message, 'err'); }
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
        if (!j || !j.data || !j.data.state) throw new Error('File không đúng định dạng sao lưu của ứng dụng');
        if (!(await U.confirm('Nhập cấu hình sẽ thay thế chỉ báo, danh mục, nét vẽ và ghi chú hiện tại. Tiếp tục?', 'Nhập'))) return;
        Object.entries(j.data).forEach(([k, v]) => U.store.set(k, v));
        location.reload();
      } catch (e) { U.toast('Lỗi nhập cấu hình: ' + e.message, 'err', 5000); }
      finally { U.$('#importFile').value = ''; }
    },

    help() {
      U.modal({
        title: `${U.icon('help', 16)} Hướng dẫn sử dụng & tuỳ biến`, wide: true, footer: null,
        body: `<div class="help">
          <h5>Dùng nhanh</h5>
          <ul><li>Gõ mã ở bất kỳ đâu (hoặc ô tìm kiếm) rồi Enter để mở biểu đồ. Mỗi mã mở thành 1 tab.</li>
          <li><b>fx Các chỉ báo & Chiến lược</b>: bật/tắt 19 chỉ báo và 6 robot tín hiệu; bấm tên chỉ báo trên biểu đồ để đổi thông số.</li>
          <li>Công cụ vẽ bên trái: kéo để vẽ, bấm để chọn, kéo để di chuyển, <kbd>Delete</kbd> để xoá, <kbd>Ctrl/Cmd+Z</kbd> để hoàn tác.</li>
          <li>Kéo mép trên của mỗi khung chỉ báo để đổi độ cao; nút ▲ ▼ để đổi thứ tự.</li>
          <li>Phần <b>Phân tích mã</b> bên dưới: tổng quan kỹ thuật, sóng & mô hình, bối cảnh dòng tiền, lịch sử robot, bộ lọc nhiều mã.</li></ul>
          <h5>Hội đồng Agent</h5>
          <ul><li>9 agent theo 9 trường phái (xu hướng, động lượng, mẫu hình tăng trưởng, lướt sóng, đảo chiều, dòng tiền, định giá, thị trường chung, quản trị rủi ro) cùng chấm điểm mã đang xem.</li>
          <li>Dải ngay dưới thanh công cụ cho kết quả 3 kỳ hạn <b>NH</b> (1–4 tuần), <b>TH</b> (1–6 tháng), <b>DH</b> (6–24 tháng). Bấm vào một kỳ hạn để vẽ <b>vùng mua, cắt lỗ, mục tiêu và tỷ trọng</b> lên biểu đồ.</li>
          <li>Thanh bên phải mở sẵn <b>Bảng quyết định</b>: kế hoạch, số cổ phiếu nên mua theo vốn và % rủi ro của bạn, phiếu bầu từng agent, kết quả kiểm định sau phí/thuế/T+2.</li>
          <li><b>Vốn & rủi ro</b>: nhập vốn, % rủi ro mỗi lệnh, phí, thuế; bật cảnh báo âm thanh/thông báo khi tín hiệu đổi hoặc giá chạm cắt lỗ/mục tiêu.</li>
          <li><b>Bộ lọc tín hiệu</b> chấm điểm 3 kỳ hạn và đề xuất tỷ trọng cho từng mã trong rổ.</li></ul>
          <h5>Sửa ứng dụng</h5>
          <ul><li><code>js/config.js</code> — tên ứng dụng, mã mặc định, danh mục theo dõi, màu sắc, chỉ báo bật sẵn.</li>
          <li><code>js/indicators.js</code> — công thức chỉ báo; <code>js/registry.js</code> — khai báo cách vẽ (thêm chỉ báo mới ở đây).</li>
          <li><code>js/signals.js</code> — điều kiện mua/bán của các robot.</li>
          <li><code>js/data.js</code> — nguồn dữ liệu (API VNDirect); <code>css/style.css</code> — giao diện.</li>
          <li>Xem chi tiết trong file <code>README.md</code> đi kèm.</li></ul>
          <h5>Dữ liệu</h5>
          <p>Giá lấy từ API công khai của VNDirect, có thể trễ vài giây đến vài phút. Nếu thấy nhãn <b>DỮ LIỆU MẪU</b>, ứng dụng không kết nối được nguồn dữ liệu: hãy kiểm tra mạng, hoặc chạy <code>python3 server.py</code> rồi mở <code>http://localhost:8000</code>.</p>
        </div>`,
      });
    },
  };

  window.App = App;
  document.addEventListener('DOMContentLoaded', async () => {
    if (!window.LightweightCharts) { document.body.innerHTML = '<p style="padding:24px;font-family:sans-serif">Thiếu thư viện biểu đồ (vendor/lightweight-charts.standalone.production.js). Hãy giữ nguyên cấu trúc thư mục.</p>'; return; }
    if (window.Sync) await Sync.init().catch(() => false); // lấy dữ liệu mới nhất từ server.py trước khi vẽ
    App.init();
  });
})();
