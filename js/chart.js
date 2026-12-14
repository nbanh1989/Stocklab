/* =====================================================================
 * QUẢN LÝ BIỂU ĐỒ  —  khung giá chính + các khung chỉ báo đồng bộ
 * ---------------------------------------------------------------------
 * Dùng thư viện TradingView Lightweight Charts 4.2.1 (vendor/...).
 * Mỗi khung chỉ báo là 1 biểu đồ riêng, đồng bộ thanh thời gian & con trỏ.
 * ===================================================================== */
(function () {
  const LWC = window.LightweightCharts;
  const CFG = window.APP_CONFIG;
  const RANGE_DAYS = { '1n': 1, '5n': 5, '1t': 31, '3t': 92, '6t': 183, '1y': 366, '5y': 1827 };
  const BAR_SEC = { '1': 60, '5': 300, '15': 900, '60': 3600, 'D': 86400, 'W': 7 * 86400, 'M': 30 * 86400 };

  const fmtFor = (kind, sym) => {
    if (kind === 'vol') return { type: 'custom', minMove: 1, formatter: (v) => U.vol(v) };
    if (kind === 'price') return { type: 'custom', minMove: U.isIndex(sym) ? 0.01 : 1, formatter: (v) => U.price(v, sym) };
    return { type: 'custom', minMove: 0.01, formatter: (v) => U.num(v, 2) };
  };
  const fmtVal = (kind, v, sym) => (kind === 'vol' ? U.vol(v) : kind === 'price' ? U.price(v, sym) : U.num(v, 2));

  function tickFmt(time, type) {
    const d = new Date(time * 1000);
    if (type === 0) return String(d.getUTCFullYear());
    if (type === 1) return 'Tháng ' + (d.getUTCMonth() + 1);
    if (type === 2) return String(d.getUTCDate());
    return String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0');
  }

  class ChartManager {
    constructor(root, app) {
      this.app = app;
      this.root = root;
      this.bars = [];
      this.symbol = '';
      this.res = 'D';
      this.chartType = (app.state && app.state.chartType) || 'candle';
      this.overlays = []; // {ind, def, series:[], lines:[], out}
      this.panes = [];    // {ind, def, el, chart, series:[], lines:[], out, extra}
      this.compares = []; // {symbol, color, series, values}
      this.signalEvents = {};
      this.mainMax = false;
      this.maxUid = null;
      this.hoverIndex = null;
      this.plan = null;          // kế hoạch giao dịch đang vẽ (từ Hội đồng Agent)
      this.extraMarkers = [];    // điểm mua/bán đồng thuận
      this._syncing = false;
      this.buildDom();
      this.createMain();
      window.addEventListener('resize', U.debounce(() => this.fitHeight(), 150));
    }

    /* ---------------- Khởi tạo DOM ---------------- */
    buildDom() {
      this.root.innerHTML = `
        <div class="chart-stack">
          <div class="pane main">
            <div class="pane-chart"></div>
            <div class="legend main-legend"><div class="lg-row lg-ohlc"></div><div class="lg-row lg-chips"></div></div>
            <div class="demo-flag hidden">DỮ LIỆU MẪU</div>
          </div>
        </div>`;
      this.stack = U.$('.chart-stack', this.root);
      this.mainEl = U.$('.pane.main', this.root);
      this.stack.addEventListener('click', (e) => this.onClick(e));
      this.stack.addEventListener('dblclick', (e) => {
        const r = e.target.closest('.pane-resize'); if (!r) return;
        const p = this.panes.find((x) => x.el === r.parentElement); if (!p) return;
        delete p.ind.height; p.el.style.height = (p.def.height || 100) + 'px'; this.app.saveIndicators();
      });
      this.stack.addEventListener('pointerdown', (e) => this.onResizeStart(e));
      // ghi lại lúc người dùng chạm/kéo/cuộn biểu đồ: chỉ khi đó khung phụ mới được kéo khung giá chính theo
      const mark = (e) => { if (e.type !== 'pointermove' || e.buttons) this._userTs = Date.now(); };
      ['pointerdown', 'pointermove', 'wheel', 'touchstart', 'touchmove'].forEach((ev) => this.stack.addEventListener(ev, mark, { passive: true, capture: true }));
    }

    chartOpts(timeVisible) {
      const intraday = !['D', 'W', 'M'].includes(this.res);
      return {
        autoSize: true,
        layout: { background: { type: 'solid', color: U.cssVar('--chart-bg') }, textColor: U.cssVar('--chart-text'), fontSize: 11, fontFamily: "'JetBrains Mono', ui-monospace, Menlo, Consolas, monospace" },
        grid: { vertLines: { color: U.cssVar('--chart-grid') }, horzLines: { color: U.cssVar('--chart-grid') } },
        crosshair: {
          mode: LWC.CrosshairMode.Normal,
          vertLine: { color: U.cssVar('--chart-cross'), labelBackgroundColor: U.cssVar('--chart-label') },
          horzLine: { color: U.cssVar('--chart-cross'), labelBackgroundColor: U.cssVar('--chart-label') },
        },
        rightPriceScale: { borderColor: U.cssVar('--chart-border'), minimumWidth: 80, scaleMargins: { top: 0.12, bottom: 0.08 } },
        timeScale: {
          visible: timeVisible, borderColor: U.cssVar('--chart-border'), timeVisible: intraday, secondsVisible: false,
          rightOffset: 6, barSpacing: 7, minBarSpacing: 0.3, tickMarkFormatter: tickFmt,
        },
        localization: { locale: 'vi-VN', timeFormatter: (t) => (intraday ? U.dateTime(t) : U.date(t)) },
      };
    }

    createMain() {
      const el = U.$('.pane-chart', this.mainEl);
      this.main = LWC.createChart(el, { ...this.chartOpts(true), watermark: { visible: true, text: '', fontSize: 64, color: U.cssVar('--watermark'), horzAlign: 'center', vertAlign: 'center' } });
      this.mainSeries = this.createMainSeries();
      this.main.subscribeCrosshairMove((p) => this.onCrosshair(this.main, p));
      this.main.timeScale().subscribeVisibleLogicalRangeChange((r) => this.syncRange(this.main, r));
      this.drawings = new window.DrawingLayer(this);
    }

    createMainSeries() {
      const up = CFG.colors.up, down = CFG.colors.down;
      const pf = { ...fmtFor('price', this.symbol) };
      const t = this.chartType;
      const auto = { autoscaleInfoProvider: (orig) => this.planAutoscale(orig) };
      if (t === 'bar') return this.main.addBarSeries({ upColor: up, downColor: down, thinBars: false, priceFormat: pf, ...auto });
      if (t === 'line') return this.main.addLineSeries({ color: '#38bdf8', lineWidth: 2, priceFormat: pf, ...auto });
      if (t === 'area') return this.main.addAreaSeries({ lineColor: '#38bdf8', topColor: 'rgba(56,189,248,.35)', bottomColor: 'rgba(56,189,248,0)', lineWidth: 2, priceFormat: pf, ...auto });
      return this.main.addCandlestickSeries({ upColor: up, downColor: down, borderUpColor: up, borderDownColor: down, wickUpColor: up, wickDownColor: down, priceFormat: pf, ...auto });
    }

    mainData() {
      const t = this.chartType;
      if (t === 'line' || t === 'area') return this.bars.map((b) => ({ time: b.time, value: b.close }));
      if (t === 'heikin') {
        const out = []; let po = 0, pc = 0;
        this.bars.forEach((b, i) => {
          const c = (b.open + b.high + b.low + b.close) / 4; const o = i ? (po + pc) / 2 : (b.open + b.close) / 2;
          out.push({ time: b.time, open: o, high: Math.max(b.high, o, c), low: Math.min(b.low, o, c), close: c }); po = o; pc = c;
        });
        return out;
      }
      return this.bars.map((b) => ({ time: b.time, open: b.open, high: b.high, low: b.low, close: b.close }));
    }

    allCharts() { return [{ chart: this.main, holder: null }, ...this.panes.map((p) => ({ chart: p.chart, holder: p }))]; }

    /* ---------------- Nạp dữ liệu ---------------- */
    // Nạp mã mới hoặc khung thời gian mới
    load(symbol, res, bars, meta = {}) {
      const changedRes = res !== this.res;
      this.symbol = symbol; this.res = res; this.bars = bars; this.meta = meta;
      this.compares.forEach((c) => this.main.removeSeries(c.series)); this.compares = [];
      if (changedRes) this.applyTheme();
      this.main.applyOptions({ watermark: { text: symbol } });
      this.mainSeries.applyOptions({ priceFormat: fmtFor('price', symbol) });
      this.mainSeries.setData(this.mainData());
      this.rebuild(false);
      this.setRange(this.app.state.range || (['D'].includes(res) ? '6t' : 'all'), true);
      this.drawings.load(symbol);
      this.updatePriceMode();
    }

    // Cập nhật nến mới (tự động làm mới trong phiên) mà không đổi vùng đang xem
    update(bars) {
      const range = this.main.timeScale().getVisibleLogicalRange();
      const grew = bars.length - this.bars.length;
      this.bars = bars;
      this.mainSeries.setData(this.mainData());
      this.computeAll();
      if (range) this.main.timeScale().setVisibleLogicalRange({ from: range.from + grew, to: range.to + grew });
      this.drawings.redraw();
    }

    setChartType(t) {
      this.chartType = t;
      this.main.removeSeries(this.mainSeries); // các đường ngang gắn với series cũ cũng mất theo
      this.overlays.forEach((o) => { o.lines = []; });
      this.mainSeries = this.createMainSeries();
      this.mainSeries.setData(this.mainData());
      this.rebuild(true); // dựng lại đường đè để chúng nằm trên nến
      this.drawings.redraw();
    }

    /* ---------------- Dựng lại chỉ báo ---------------- */
    rebuild(keepRange = true) {
      const range = keepRange ? this.curLR() : null;
      this.overlays.forEach((o) => { o.series.forEach((s) => { try { this.main.removeSeries(s); } catch (e) { /* đã xoá */ } }); o.lines.forEach((l) => { try { this.mainSeries.removePriceLine(l); } catch (e) { /* */ } }); });
      this.panes.forEach((p) => { p.dead = true; p.chart.remove(); p.el.remove(); });
      this.overlays = []; this.panes = [];
      for (const ind of this.app.state.indicators) {
        const def = IndicatorRegistry.get(ind.id); if (!def) continue;
        if (def.place === 'overlay') this.overlays.push({ ind, def, series: [], lines: [] });
        else this.createPane(ind, def);
      }
      this.computeAll();
      if (this.pctMode) this.overlays.forEach((o) => o.series.forEach((x) => x.applyOptions({ visible: false })));
      this.layout();
      if (range) this.setLR(range);
      else this.syncRange(this.main, this.main.timeScale().getVisibleLogicalRange());
    }

    createPane(ind, def) {
      const el = U.h(`
        <div class="pane sub" data-uid="${ind.uid}">
          <div class="pane-resize" title="Kéo lên/xuống để đổi độ cao (nhấp đúp để đặt lại)"></div>
          <div class="pane-chart"></div>
          <div class="pane-head">
            <button class="pane-title" data-act="settings" title="Sửa thông số"></button>
            <span class="pane-legend"></span>
          </div>
          <div class="pane-ctrls">
            <button data-act="settings" title="Cài đặt thông số">${U.icon('sliders', 12)}</button>
            <button data-act="up" title="Đưa khung lên trên">${U.icon('chevUp', 12)}</button>
            <button data-act="down" title="Đưa khung xuống dưới">${U.icon('chevDown', 12)}</button>
            <button data-act="max" title="Phóng to khung (bấm lại để thu nhỏ)">${U.icon('maximize', 12)}</button>
            <button data-act="close" title="Tắt chỉ báo (bật lại trong menu fx)">${U.icon('x', 12)}</button>
          </div>
        </div>`);
      el.style.height = (ind.height || def.height || 100) + 'px';
      this.stack.appendChild(el);
      const base = this.chartOpts(false); base.layout.attributionLogo = false; // logo TradingView chỉ hiện ở khung giá chính
      const chart = LWC.createChart(U.$('.pane-chart', el), { ...base, rightPriceScale: { borderColor: U.cssVar('--chart-border'), minimumWidth: 80, scaleMargins: { top: 0.18, bottom: 0.06 } } });
      const holder = { ind, def, el, chart, series: [], lines: [], extra: null };
      chart.subscribeCrosshairMove((p) => this.onCrosshair(chart, p));
      chart.timeScale().subscribeVisibleLogicalRangeChange((r) => this.syncRange(chart, r));
      this.panes.push(holder);
      if (def.load) {
        const sym = this.symbol;
        def.load(sym).then((x) => { if (!holder.dead && sym === this.symbol) { holder.extra = x; this.computeHolder(holder, this.makeCtx(), true); this.renderLegends(); } });
      }
      return holder;
    }

    makeCtx() {
      const b = this.bars;
      return { bars: b, o: b.map((x) => x.open), h: b.map((x) => x.high), l: b.map((x) => x.low), c: b.map((x) => x.close), v: b.map((x) => x.volume), symbol: this.symbol, res: this.res };
    }

    futureTime(k) {
      const last = this.bars[this.bars.length - 1]; return last ? last.time + k * (BAR_SEC[this.res] || 86400) : k;
    }

    toData(spec) {
      const out = []; const n = this.bars.length; const vals = spec.values || [];
      for (let i = 0; i < vals.length; i++) {
        const t = i < n ? this.bars[i].time : this.futureTime(i - n + 1);
        const v = vals[i];
        if (v == null || !isFinite(v)) { if (i < n) out.push({ time: t }); continue; }
        const p = { time: t, value: v };
        if (spec.colors && spec.colors[i]) p.color = spec.colors[i];
        out.push(p);
      }
      for (let i = vals.length; i < n; i++) out.push({ time: this.bars[i].time });
      return out;
    }

    makeSeries(chart, spec, isPane, def) {
      const fmt = fmtFor(spec.fmt || (isPane ? def.format : 'price'), this.symbol);
      const base = { priceFormat: fmt, priceLineVisible: false, lastValueVisible: isPane && !spec.hideLegend, crosshairMarkerVisible: false };
      let s;
      if (spec.kind === 'hist') s = chart.addHistogramSeries({ ...base, color: spec.color || '#64748b', base: 0 });
      else if (spec.kind === 'area') s = chart.addAreaSeries({ ...base, lineColor: spec.color, topColor: spec.top || 'rgba(56,189,248,.25)', bottomColor: 'rgba(0,0,0,0)', lineWidth: spec.width || 1.5 });
      else {
        s = chart.addLineSeries({
          ...base, color: spec.color, lineWidth: spec.width || 1.5, lineStyle: spec.style || 0, lineType: spec.lineType || 0,
          ...(spec.dots ? { lineVisible: false, pointMarkersVisible: true, pointMarkersRadius: 1.6 } : {}),
        });
      }
      return s;
    }

    computeHolder(h, ctx, isPane) {
      const chart = isPane ? h.chart : this.main;
      let out;
      try { out = h.def.compute(ctx, h.ind.params, h.extra) || { series: [] }; } catch (e) { console.error('Chỉ báo lỗi', h.def.id, e); out = { series: [] }; }
      h.out = out;
      const sig = (out.series || []).map((s) => s.kind + (s.dots ? 'd' : '')).join(',');
      if (h.sig !== sig || h.series.length !== out.series.length) {
        h.series.forEach((s) => { try { chart.removeSeries(s); } catch (e) { /* */ } });
        h.series = out.series.map((sp) => this.makeSeries(chart, sp, isPane, h.def));
        h.sig = sig;
      }
      out.series.forEach((sp, k) => {
        const s = h.series[k];
        s.applyOptions(sp.kind === 'line' ? { color: sp.color, lineWidth: sp.width || 1.5, lineStyle: sp.style || 0 } : {});
        if (out.range) s.applyOptions({ autoscaleInfoProvider: () => ({ priceRange: { minValue: out.range[0], maxValue: out.range[1] } }) });
        s.setData(this.toData(sp));
      });
      // đường ngang cố định
      const target = isPane ? h.series[0] : this.mainSeries;
      h.lines.forEach((l) => { try { (h.lineOwner || target).removePriceLine(l); } catch (e) { /* */ } });
      h.lines = []; h.lineOwner = target;
      if (target) (out.lines || []).forEach((l) => h.lines.push(target.createPriceLine({ price: l.price, color: l.color, lineWidth: 1, lineStyle: l.style ?? 2, axisLabelVisible: !!l.title, title: l.title || '' })));
    }

    computeAll() {
      if (!this.bars.length) { this.renderLegends(); return; }
      const ctx = this.makeCtx();
      this.overlays.forEach((o) => this.computeHolder(o, ctx, false));
      this.panes.forEach((p) => this.computeHolder(p, ctx, true));
      this.compares.forEach((c) => c.series.setData(this.compareData(c)));
      this.computeSignals();
      this.renderLegends();
    }

    /* ---------------- Tín hiệu robot -> mũi tên trên nến ---------------- */
    computeSignals() {
      const on = this.app.state.signals || {};
      this.signalEvents = {};
      const markers = [];
      for (const id of Object.keys(on)) {
        const ev = Signals.run(id, this.bars, on[id]);
        this.signalEvents[id] = ev;
        for (const e of ev) {
          const b = this.bars[e.i]; if (!b) continue;
          const m = { time: b.time, text: e.label };
          if (e.type === 'buy') Object.assign(m, { position: 'belowBar', color: CFG.colors.up, shape: 'arrowUp' });
          else if (e.type === 'sell') Object.assign(m, { position: 'aboveBar', color: CFG.colors.down, shape: 'arrowDown' });
          else if (e.cross) Object.assign(m, { position: e.type === 'bull' ? 'belowBar' : 'aboveBar', color: e.type === 'bull' ? '#f59e0b' : '#a855f7', shape: 'square' });
          else Object.assign(m, { position: e.type === 'bull' ? 'belowBar' : 'aboveBar', color: e.type === 'bull' ? '#22d3ee' : '#fb923c', shape: 'circle' });
          markers.push(m);
        }
      }
      const times = new Set(this.bars.map((b) => b.time));
      for (const e of this.extraMarkers) {
        if (!times.has(e.time)) continue;
        markers.push(e.type === 'buy' ? { time: e.time, position: 'belowBar', color: e.color, shape: 'arrowUp', text: e.label }
          : { time: e.time, position: 'aboveBar', color: e.stop ? CFG.colors.down : e.color, shape: e.stop ? 'square' : 'arrowDown', text: e.label });
      }
      markers.sort((a, b) => a.time - b.time);
      this.mainSeries.setMarkers(markers);
    }

    /* ---------------- Kế hoạch giao dịch & điểm mua/bán đồng thuận ---------------- */
    // Mở rộng thang giá để luôn thấy vùng mua, cắt lỗ và mục tiêu 1
    planAutoscale(orig) {
      const r = orig(); const p = this.plan;
      if (!r || !p || this.pctMode) return r;
      return { priceRange: { minValue: Math.min(r.priceRange.minValue, p.stop), maxValue: Math.max(r.priceRange.maxValue, p.t1) }, margins: r.margins };
    }
    rightPad() { return this.plan ? 24 : 4; }
    // Đặt vùng nhìn của khung giá chính. Thư viện áp dụng không đồng bộ, nên nhớ lại vùng vừa đặt
    // để các bước ngay sau (vẽ kế hoạch, dựng lại chỉ báo) không đọc nhầm vùng cũ.
    setLR(r) { this._lastLR = { r, t: performance.now() }; this.main.timeScale().setVisibleLogicalRange(r); }
    curLR() { const x = this._lastLR; return x && performance.now() - x.t < 800 ? x.r : this.main.timeScale().getVisibleLogicalRange(); }
    setPlan(p) {
      const had = !!this.plan; this.plan = p || null;
      const n = this.bars.length; const r = this.curLR();
      if (n && r && had !== !!this.plan && r.to > n - 12) { const pad = this.rightPad(); const d = n - 1 + pad - r.to; this.setLR({ from: r.from + d, to: r.to + d }); }
      this.mainSeries.applyOptions({ autoscaleInfoProvider: (orig) => this.planAutoscale(orig) }); // buộc tính lại thang giá
      this.drawings.redraw();
    }
    setExtraMarkers(list) { this.extraMarkers = list || []; this.computeSignals(); }

    /* ---------------- So sánh với mã khác ---------------- */
    compareData(c) {
      const map = new Map(c.bars.map((b) => [this.res === 'D' || this.res === 'W' || this.res === 'M' ? b.time : b.time, b.close]));
      let last = null;
      return this.bars.map((b) => { const v = map.get(b.time); if (v != null) last = v; return last == null ? { time: b.time } : { time: b.time, value: last }; });
    }
    addCompare(symbol, bars) {
      const palette = ['#f472b6', '#facc15', '#a3e635', '#fb923c', '#22d3ee'];
      const color = palette[this.compares.length % palette.length];
      const series = this.main.addLineSeries({ color, lineWidth: 2, priceLineVisible: false, lastValueVisible: true, title: symbol, priceFormat: fmtFor('price', symbol) });
      const c = { symbol, color, series, bars };
      this.compares.push(c);
      series.setData(this.compareData(c));
      this.updatePriceMode();
      this.renderLegends();
    }
    removeCompare(symbol) {
      const c = this.compares.find((x) => x.symbol === symbol); if (!c) return;
      this.main.removeSeries(c.series); this.compares = this.compares.filter((x) => x !== c);
      this.updatePriceMode(); this.renderLegends();
    }

    /* ---------------- Thang giá: %, log, tự động ---------------- */
    updatePriceMode() {
      const st = this.app.state;
      const mode = this.compares.length || st.scalePct ? LWC.PriceScaleMode.Percentage : st.scaleLog ? LWC.PriceScaleMode.Logarithmic : LWC.PriceScaleMode.Normal;
      this.main.priceScale('right').applyOptions({ mode, autoScale: st.scaleAuto !== false });
      // Ở thang %, mỗi đường tự quy về % của chính nó nên các đường MA sẽ lệch khỏi nến -> tạm ẩn
      const pct = mode === LWC.PriceScaleMode.Percentage;
      this.overlays.forEach((o) => o.series.forEach((s) => s.applyOptions({ visible: !pct })));
      this.pctMode = pct;
      setTimeout(() => this.drawings.redraw(), 30);
    }

    /* ---------------- Khoảng thời gian hiển thị ---------------- */
    setRange(key, silent) {
      const n = this.bars.length; if (!n) return;
      const ts = this.main.timeScale();
      if (key === 'all' || !RANGE_DAYS[key]) { this.setLR({ from: -2, to: n + this.rightPad() }); }
      else {
        const from = this.bars[n - 1].time - RANGE_DAYS[key] * 86400;
        let i = n - 1; while (i > 0 && this.bars[i - 1].time >= from) i--;
        if (n - i < 3) i = Math.max(0, n - 3);
        this.setLR({ from: i - 0.5, to: n - 1 + this.rightPad() });
      }
      if (!silent) { this.app.state.range = key; this.app.saveState(); }
      this.app.markRange && this.app.markRange(key);
    }

    /* ---------------- Đồng bộ thời gian & con trỏ giữa các khung ---------------- */
    syncRange(src, r) {
      if (this._syncing || !r) return;
      // Khung phụ tự đổi vùng nhìn khi vừa nạp dữ liệu (không do người dùng) -> khung phụ theo khung giá chính,
      // tránh trường hợp khung giá chính bị kéo lệch sang phải sau khi đổi khung thời gian / vẽ kế hoạch.
      if (src !== this.main && Date.now() - (this._userTs || 0) > 2500) {
        const m = this.main.timeScale().getVisibleLogicalRange();
        if (m && (Math.abs(m.from - r.from) > 0.01 || Math.abs(m.to - r.to) > 0.01)) {
          this._syncing = true; try { src.timeScale().setVisibleLogicalRange(m); } catch (e) { /* */ } this._syncing = false;
        }
        return;
      }
      this._syncing = true;
      for (const { chart } of this.allCharts()) if (chart !== src) { try { chart.timeScale().setVisibleLogicalRange(r); } catch (e) { /* */ } }
      this._syncing = false;
      this.drawings && this.drawings.redraw();
    }

    indexOfTime(t) {
      const b = this.bars; let lo = 0, hi = b.length - 1;
      while (lo <= hi) { const m = (lo + hi) >> 1; if (b[m].time === t) return m; if (b[m].time < t) lo = m + 1; else hi = m - 1; }
      return -1;
    }

    onCrosshair(src, p) {
      if (this._crossSync) return;
      this._crossSync = true;
      const t = p && p.time != null ? p.time : null;
      const i = t != null ? this.indexOfTime(t) : -1;
      for (const { chart, holder } of this.allCharts()) {
        if (chart === src) continue;
        try {
          if (i < 0 || !p.point) { chart.clearCrosshairPosition(); continue; }
          if (!holder) { chart.setCrosshairPosition(this.bars[i].close, t, this.mainSeries); continue; }
          const sp = holder.out && holder.out.series && holder.out.series.find((s) => s.values && s.values[i] != null);
          const s = sp ? holder.series[holder.out.series.indexOf(sp)] : holder.series[0];
          if (s) chart.setCrosshairPosition(sp ? sp.values[i] : 0, t, s);
        } catch (e) { /* bỏ qua */ }
      }
      this._crossSync = false;
      this.hoverIndex = i >= 0 ? i : null;
      this.renderLegends();
    }

    /* ---------------- Chú giải (legend) ---------------- */
    renderLegends() {
      const n = this.bars.length;
      const i = this.hoverIndex != null ? this.hoverIndex : n - 1;
      const b = this.bars[i];
      const ohlc = U.$('.lg-ohlc', this.root), chips = U.$('.lg-chips', this.root);
      const sym = this.symbol;
      if (!b) { ohlc.innerHTML = `<b class="lg-sym">${U.esc(sym)}</b>`; chips.innerHTML = ''; return; }
      const prev = this.bars[i - 1] || b;
      const ch = b.close - prev.close, pc = prev.close ? (ch / prev.close) * 100 : 0;
      const cl = U.cls(ch);
      const resLabel = { '1': '1m', '5': '5m', '15': '15m', '60': '1h', D: 'D', W: 'W', M: 'M' }[this.res];
      ohlc.innerHTML = `<b class="lg-sym">${U.esc(sym)}</b><span class="lg-res">${resLabel}</span><span class="lg-ex">${U.esc(this.meta.exchange || '')}</span>
        <span>O <b class="${cl}">${U.price(b.open, sym)}</b></span><span>H <b class="${cl}">${U.price(b.high, sym)}</b></span>
        <span>L <b class="${cl}">${U.price(b.low, sym)}</b></span><span>C <b class="${cl}">${U.price(b.close, sym)}</b></span>
        <b class="${cl}">${U.signed(ch, U.isIndex(sym) ? 2 : 0)} (${U.pct(pc)})</b><span>V (KL) <b>${U.vol(b.volume)}</b></span>
        ${this.hoverIndex != null ? `<span class="muted">${['D', 'W', 'M'].includes(this.res) ? U.date(b.time) : U.dateTime(b.time)}</span>` : ''}`;
      // chip của các đường vẽ đè
      const parts = [];
      for (const o of this.overlays) {
        if (!o.out) continue;
        (o.out.series || []).forEach((sp) => {
          if (!sp.label || sp.hideLegend) return;
          const v = sp.values[i];
          parts.push(`<button class="lg-chip" data-act="settings" data-uid="${o.ind.uid}" style="--c:${sp.color}" title="Bấm để đổi thông số ${U.esc(o.def.title(o.ind.params))}">${U.esc(sp.label)} <b>${v == null ? '—' : U.price(v, sym)}</b></button>`);
        });
      }
      for (const c of this.compares) {
        const m = this.compareData(c); const v = m[i] && m[i].value;
        parts.push(`<button class="lg-chip" data-act="uncompare" data-sym="${c.symbol}" style="--c:${c.color}" title="Bấm để bỏ so sánh">${U.esc(c.symbol)} <b>${v == null ? '—' : U.price(v, c.symbol)}</b> ✕</button>`);
      }
      if (this.overlays.length || this.compares.length) parts.push(`<button class="lg-chip ghost" data-act="indicators" title="Thêm / bớt chỉ báo">${U.icon('sliders', 11)}</button>`);
      const zz = this.app.state.indicators.some((x) => x.id === 'zigzag');
      parts.push(`<button class="lg-chip tool ${this.mainMax ? 'on' : ''}" data-act="zoom" title="Phóng to khung nến chính (bấm lại để thu nhỏ)">${U.icon('maximize', 10)} Phóng to nến</button>`);
      parts.push(`<button class="lg-chip tool ${zz ? 'on' : ''}" data-act="pattern" title="Bật/tắt sóng ZigZag và hỗ trợ/kháng cự tự động">${U.icon('wave', 10)} Mẫu hình</button>`);
      chips.innerHTML = parts.join('');
      // legend khung riêng
      for (const p of this.panes) {
        const title = U.$('.pane-title', p.el), leg = U.$('.pane-legend', p.el);
        title.innerHTML = `${U.esc(p.def.title(p.ind.params))} ${U.icon('sliders', 10)}`;
        if (!p.out) { leg.innerHTML = ''; continue; }
        let items;
        if (p.out.legend) items = p.out.legend(i);
        else items = (p.out.series || []).filter((s) => s.label && !s.hideLegend).map((s) => ({ t: `${s.label}: ${s.values[i] == null ? '—' : fmtVal(s.fmt || p.def.format, s.values[i], sym)}`, c: (s.colors && s.colors[i]) || s.color }));
        leg.innerHTML = items.map((x) => `<span style="color:${x.c}">${U.esc(x.t)}</span>`).join('') + (p.out.note ? `<span class="muted">${U.esc(p.out.note)}</span>` : '')
          + (p.def.load && !p.extra ? '<span class="muted">đang tải…</span>' : '');
      }
    }

    /* ---------------- Bố cục các khung ---------------- */
    layout() {
      const anyMax = this.maxUid && this.panes.some((p) => p.ind.uid === this.maxUid);
      this.mainEl.classList.toggle('hidden', !!anyMax);
      this.panes.forEach((p) => {
        const hide = this.mainMax || (anyMax && p.ind.uid !== this.maxUid);
        p.el.classList.toggle('hidden', hide);
        p.el.classList.toggle('maxed', anyMax && p.ind.uid === this.maxUid);
      });
      this.renderLegends();
      this.fitHeight();
      // chỉ khung dưới cùng đang hiện mới có trục thời gian
      const visible = this.allCharts().filter(({ holder }) => (holder ? !holder.el.classList.contains('hidden') : !this.mainEl.classList.contains('hidden')));
      this.allCharts().forEach(({ chart }) => chart.applyOptions({ timeScale: { visible: visible.length && chart === visible[visible.length - 1].chart } }));
      setTimeout(() => this.drawings.resize(), 30);
    }

    // Khu biểu đồ tự cao thêm khi bật nhiều khung chỉ báo (khung giá chính luôn ≥ 320px)
    fitHeight() {
      const area = this.root.parentElement; if (!area) return;
      const subs = this.panes.filter((p) => !p.el.classList.contains('hidden') && !p.el.classList.contains('maxed'));
      const sum = subs.reduce((a, p) => a + (p.ind.height || p.def.height || 100), 0);
      // giao diện điện thoại có thể tự đặt chiều cao gốc (app.chartBase) và khung giá tối thiểu (app.chartMinMain)
      const base = this.app.chartBase ? this.app.chartBase() : Math.max(560, window.innerHeight - 250);
      area.style.height = Math.max(base, (this.app.chartMinMain || 320) + sum) + 'px';
    }

    applyTheme() {
      for (const { chart } of this.allCharts()) {
        const o = this.chartOpts(false); delete o.timeScale.visible; delete o.autoSize;
        delete o.timeScale.barSpacing; delete o.timeScale.rightOffset; // không đặt lại độ rộng nến -> giữ vùng đang xem
        chart.applyOptions(o);
      }
      this.main.applyOptions({ watermark: { color: U.cssVar('--watermark') } });
      this.layout();
    }

    /* ---------------- Nút bấm trong khung ---------------- */
    onClick(e) {
      const b = e.target.closest('[data-act]'); if (!b) return;
      const act = b.dataset.act;
      const paneEl = b.closest('.pane.sub');
      const uid = b.dataset.uid || (paneEl && paneEl.dataset.uid);
      if (act === 'zoom') { this.mainMax = !this.mainMax; this.maxUid = null; this.layout(); return; }
      if (act === 'pattern') { this.app.toggleIndicator('zigzag'); return; }
      if (act === 'indicators') { this.app.openIndicators(); return; }
      if (act === 'uncompare') { this.removeCompare(b.dataset.sym); return; }
      if (!uid) return;
      if (act === 'settings') this.app.openIndicatorSettings(uid);
      else if (act === 'close') this.app.removeIndicator(uid);
      else if (act === 'up' || act === 'down') this.app.moveIndicator(uid, act === 'up' ? -1 : 1);
      else if (act === 'max') { this.maxUid = this.maxUid === uid ? null : uid; this.mainMax = false; this.layout(); }
    }

    onResizeStart(e) {
      const r = e.target.closest('.pane-resize'); if (!r) return;
      const p = this.panes.find((x) => x.el === r.parentElement); if (!p) return;
      e.preventDefault();
      const y0 = e.clientY, h0 = p.el.getBoundingClientRect().height;
      const move = (ev) => { const h = Math.max(50, Math.min(600, h0 - (ev.clientY - y0))); p.el.style.height = h + 'px'; p.ind.height = Math.round(h); };
      const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); this.app.saveIndicators(); this.fitHeight(); this.drawings.resize(); };
      window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
    }

    /* ---------------- Chụp ảnh toàn bộ biểu đồ ---------------- */
    screenshot() {
      const shots = this.allCharts().filter(({ holder }) => (holder ? !holder.el.classList.contains('hidden') : !this.mainEl.classList.contains('hidden'))).map(({ chart }) => chart.takeScreenshot());
      const draw = this.drawings.canvas;
      const w = Math.max(...shots.map((c) => c.width)); const head = 36 * (window.devicePixelRatio || 1);
      const H = shots.reduce((a, c) => a + c.height, 0) + head;
      const cv = document.createElement('canvas'); cv.width = w; cv.height = H;
      const g = cv.getContext('2d');
      g.fillStyle = U.cssVar('--chart-bg'); g.fillRect(0, 0, w, H);
      g.fillStyle = U.cssVar('--ink'); g.font = `${14 * (window.devicePixelRatio || 1)}px JetBrains Mono, monospace`;
      const last = this.bars[this.bars.length - 1];
      g.fillText(`${this.symbol} · ${this.res} · ${last ? U.date(last.time) : ''} · ${CFG.appName}`, 12, head * 0.65);
      let y = head;
      shots.forEach((c, k) => { g.drawImage(c, 0, y); if (k === 0 && draw && !this.mainEl.classList.contains('hidden')) g.drawImage(draw, 0, y, draw.width, draw.height); y += c.height; });
      return cv;
    }
  }

  window.ChartManager = ChartManager;
})();
