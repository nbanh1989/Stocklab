/* =====================================================================
 * CÔNG CỤ VẼ TRÊN BIỂU ĐỒ (trendline, đường ngang, hộp, Fibonacci, thước đo, ghi chú)
 * ---------------------------------------------------------------------
 * Nét vẽ lưu theo (thời gian, giá) nên giữ nguyên khi đổi khung thời gian.
 * Lưu tự động theo từng mã trong trình duyệt (localStorage).
 * Phím tắt: Delete/Backspace xoá nét đang chọn, Esc huỷ, Ctrl/Cmd+Z hoàn tác.
 * ===================================================================== */
(function () {
  const FIB = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];
  const FIB_COL = ['#94a3b8', '#f87171', '#fb923c', '#facc15', '#4ade80', '#38bdf8', '#94a3b8'];
  const DEF_COLOR = { trend: '#38bdf8', hline: '#f59e0b', rect: '#a78bfa', fib: '#94a3b8', measure: '#22c55e', text: '#e2e8f0' };
  const TWO_POINT = ['trend', 'rect', 'fib', 'measure'];
  const BAR_SEC = { '1': 60, '5': 300, '15': 900, '60': 3600, 'D': 86400, 'W': 7 * 86400, 'M': 30 * 86400 };

  class DrawingLayer {
    constructor(cm) {
      this.cm = cm;
      this.el = cm.mainEl;
      this.canvas = document.createElement('canvas');
      this.canvas.className = 'draw-layer';
      this.el.appendChild(this.canvas);
      this.g = this.canvas.getContext('2d');
      this.items = []; this.tool = 'cursor'; this.locked = false;
      this.selected = null; this.draft = null; this.drag = null;
      this.undoStack = []; this.redoStack = [];
      this.symbol = '';
      this.redraw = U.rafThrottle(() => this.draw());
      this.el.addEventListener('pointerdown', (e) => this.onDown(e), true);
      this.el.addEventListener('mousedown', (e) => { if (this._eat) { e.stopPropagation(); e.preventDefault(); } }, true);
      this.el.addEventListener('touchstart', (e) => { if (this._eat) e.stopPropagation(); }, { capture: true, passive: true });
      window.addEventListener('pointermove', (e) => this.onMove(e));
      window.addEventListener('pointerup', (e) => this.onUp(e));
      this.el.addEventListener('wheel', () => this.redraw(), { passive: true });
      this.el.addEventListener('mousemove', () => this.redraw());
      document.addEventListener('keydown', (e) => this.onKey(e));
      new ResizeObserver(() => this.resize()).observe(this.el);
    }

    /* ---------- Lưu / tải ---------- */
    load(symbol) { this.symbol = symbol; this.items = U.store.get('drw.' + symbol, []); this.selected = null; this.draft = null; this.undoStack = []; this.redoStack = []; this.resize(); }
    save() { U.store.set('drw.' + this.symbol, this.items); }
    snapshot() { this.undoStack.push(JSON.stringify(this.items)); if (this.undoStack.length > 100) this.undoStack.shift(); this.redoStack = []; }
    undo() { if (!this.undoStack.length) return; this.redoStack.push(JSON.stringify(this.items)); this.items = JSON.parse(this.undoStack.pop()); this.selected = null; this.save(); this.redraw(); }
    redo() { if (!this.redoStack.length) return; this.undoStack.push(JSON.stringify(this.items)); this.items = JSON.parse(this.redoStack.pop()); this.selected = null; this.save(); this.redraw(); }

    setTool(t) { this.tool = t; this.draft = null; this.el.classList.toggle('drawing', t !== 'cursor'); this.cm.app.onDrawTool && this.cm.app.onDrawTool(t); this.redraw(); }
    toggleLock() { this.locked = !this.locked; this.selected = null; this.redraw(); return this.locked; }
    async remove() {
      if (this.selected) { this.snapshot(); this.items = this.items.filter((x) => x !== this.selected); this.selected = null; this.save(); this.redraw(); return; }
      if (!this.items.length) { U.toast('Chưa có nét vẽ nào', 'info'); return; }
      if (await U.confirm(`Xoá tất cả ${this.items.length} nét vẽ của ${this.symbol}?`, 'Xoá tất cả', true)) { this.snapshot(); this.items = []; this.save(); this.redraw(); }
    }

    /* ---------- Quy đổi toạ độ ---------- */
    get bars() { return this.cm.bars; }
    step() { return BAR_SEC[this.cm.res] || 86400; }
    timeToLogical(t) {
      const b = this.bars, n = b.length; if (!n) return null;
      if (t <= b[0].time) return (t - b[0].time) / this.step();
      if (t >= b[n - 1].time) return n - 1 + (t - b[n - 1].time) / this.step();
      let lo = 0, hi = n - 1;
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (b[m].time <= t) lo = m; else hi = m; }
      return lo + (t - b[lo].time) / (b[hi].time - b[lo].time || 1);
    }
    logicalToTime(l) {
      const b = this.bars, n = b.length; if (!n) return 0;
      const i = Math.round(l);
      if (i < 0) return b[0].time + i * this.step();
      if (i > n - 1) return b[n - 1].time + (i - n + 1) * this.step();
      return b[i].time;
    }
    x(t) { const l = this.timeToLogical(t); return l == null ? null : this.cm.main.timeScale().logicalToCoordinate(l); }
    y(p) { return this.cm.mainSeries.priceToCoordinate(p); }
    toPoint(cx, cy) {
      const l = this.cm.main.timeScale().coordinateToLogical(cx); const p = this.cm.mainSeries.coordinateToPrice(cy);
      if (l == null || p == null) return null;
      return { t: this.logicalToTime(l), p };
    }
    local(e) { const r = this.canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top, inside: e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom }; }

    resize() {
      const ps = this.cm.main.priceScale('right').width() || 80;
      const tsH = this.cm.main.timeScale().height() || 0;
      const w = Math.max(10, this.el.clientWidth - ps), h = Math.max(10, this.el.clientHeight - tsH);
      const dpr = window.devicePixelRatio || 1;
      this.canvas.style.width = w + 'px'; this.canvas.style.height = h + 'px';
      this.canvas.width = Math.round(w * dpr); this.canvas.height = Math.round(h * dpr);
      this.w = w; this.h = h; this.dpr = dpr;
      this.draw();
    }

    /* ---------- Chuột ---------- */
    hit(pt) {
      const near = (ax, ay, bx, by) => {
        const dx = bx - ax, dy = by - ay; const L = dx * dx + dy * dy || 1;
        const t = Math.max(0, Math.min(1, ((pt.x - ax) * dx + (pt.y - ay) * dy) / L));
        return Math.hypot(pt.x - (ax + t * dx), pt.y - (ay + t * dy));
      };
      for (let k = this.items.length - 1; k >= 0; k--) {
        const it = this.items[k]; const g = this.geom(it); if (!g) continue;
        if (g.handles) for (let j = 0; j < g.handles.length; j++) if (Math.hypot(pt.x - g.handles[j][0], pt.y - g.handles[j][1]) < 8) return { it, handle: j };
        if (it.type === 'hline' && Math.abs(pt.y - g.y) < 6) return { it };
        if (it.type === 'trend' && near(g.x1, g.y1, g.x2, g.y2) < 6) return { it };
        if (['rect', 'fib', 'measure'].includes(it.type) && pt.x >= Math.min(g.x1, g.x2) - 4 && pt.x <= Math.max(g.x1, g.x2) + 4 && pt.y >= Math.min(g.y1, g.y2) - 4 && pt.y <= Math.max(g.y1, g.y2) + 4) return { it };
        if (it.type === 'text' && pt.x >= g.x - 4 && pt.x <= g.x + g.tw + 12 && pt.y >= g.y - 18 && pt.y <= g.y + 6) return { it };
      }
      return null;
    }

    onDown(e) {
      this._eat = false;
      if (e.button !== 0) return;
      const pt = this.local(e); if (!pt.inside || !this.bars.length) return;
      if (this.tool === 'cursor') {
        if (this.locked) return;
        const h = this.hit(pt);
        if (!h) { if (this.selected) { this.selected = null; this.redraw(); } return; }
        this.selected = h.it; this._eat = true; e.stopPropagation(); e.preventDefault();
        const start = this.toPoint(pt.x, pt.y);
        this.drag = { it: h.it, handle: h.handle, start, orig: JSON.parse(JSON.stringify(h.it)), moved: false };
        this.redraw(); return;
      }
      // đang dùng công cụ vẽ
      this._eat = true; e.stopPropagation(); e.preventDefault();
      const p = this.toPoint(pt.x, pt.y); if (!p) return;
      if (this.tool === 'hline') { this.commit({ type: 'hline', a: p }); return; }
      if (this.tool === 'text') {
        U.promptText('Ghi chú trên biểu đồ', '', 'Nhập nội dung…').then((txt) => { if (txt) this.commit({ type: 'text', a: p, text: txt }); else this.setTool('cursor'); });
        return;
      }
      if (this.draft && this.draft.waiting) { this.draft.b = p; this.commit(this.draft); return; }
      this.draft = { type: this.tool, a: p, b: p, downAt: pt };
      this.redraw();
    }

    onMove(e) {
      if (!this.bars.length) return;
      const pt = this.local(e);
      if (this.drag) {
        const p = this.toPoint(pt.x, pt.y); if (!p || !this.drag.start) return;
        const it = this.drag.it, o = this.drag.orig;
        if (!this.drag.moved) { this.snapshot(); this.drag.moved = true; }
        if (this.drag.handle != null) { it[this.drag.handle === 0 ? 'a' : 'b'] = p; }
        else {
          const dl = this.timeToLogical(p.t) - this.timeToLogical(this.drag.start.t), dp = p.p - this.drag.start.p;
          const mv = (q) => q && { t: this.logicalToTime(this.timeToLogical(q.t) + dl), p: q.p + dp };
          it.a = mv(o.a); if (o.b) it.b = mv(o.b);
        }
        this.redraw(); return;
      }
      if (this.draft) { const p = this.toPoint(pt.x, pt.y); if (p) { this.draft.b = p; this.redraw(); } }
    }

    onUp(e) {
      if (this.drag) { if (this.drag.moved) this.save(); this.drag = null; this._eat = false; this.redraw(); return; }
      if (this.draft && !this.draft.waiting) {
        const pt = this.local(e);
        const d = Math.hypot(pt.x - this.draft.downAt.x, pt.y - this.draft.downAt.y);
        if (d < 5) this.draft.waiting = true; // chế độ bấm 2 điểm
        else this.commit(this.draft);
      }
      this._eat = false;
      this.redraw();
    }

    onKey(e) {
      const tag = (document.activeElement && document.activeElement.tagName) || '';
      if (/INPUT|TEXTAREA|SELECT/.test(tag) || document.querySelector('.modal-bg')) return;
      if ((e.key === 'Delete' || e.key === 'Backspace') && this.selected) { e.preventDefault(); this.remove(); }
      else if (e.key === 'Escape') { this.draft = null; this.selected = null; this.setTool('cursor'); }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) this.redo(); else this.undo(); }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); this.redo(); }
    }

    commit(d) {
      this.snapshot();
      const it = { id: U.uid(), type: d.type, a: d.a, color: DEF_COLOR[d.type] };
      if (TWO_POINT.includes(d.type)) it.b = d.b;
      if (d.text) it.text = d.text;
      this.items.push(it); this.draft = null; this.selected = it;
      this.save(); this.setTool('cursor');
    }

    /* ---------- Vẽ ---------- */
    geom(it) {
      const x1 = it.a ? this.x(it.a.t) : null, y1 = it.a ? this.y(it.a.p) : null;
      if (y1 == null || (it.type !== 'hline' && x1 == null)) return null;
      if (it.type === 'hline') return { y: y1, handles: null };
      if (it.type === 'text') { this.g.font = '12px JetBrains Mono, monospace'; return { x: x1, y: y1, tw: this.g.measureText(it.text || '').width }; }
      const x2 = this.x(it.b.t), y2 = this.y(it.b.p); if (x2 == null || y2 == null) return null;
      return { x1, y1, x2, y2, handles: [[x1, y1], [x2, y2]] };
    }

    draw() {
      const g = this.g; if (!this.w) return;
      g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      g.clearRect(0, 0, this.w, this.h);
      if (!this.bars.length) return;
      try { this.drawPlan(); } catch (e) { /* bỏ qua */ }
      const list = this.draft ? [...this.items, this.draft] : this.items;
      for (const it of list) { try { this.drawItem(it, it === this.selected || it === this.draft); } catch (e) { /* bỏ qua nét lỗi */ } }
    }

    /* ---------- Kế hoạch giao dịch của Hội đồng Agent (hộp vào lệnh bên phải nến cuối) ---------- */
    drawPlan() {
      const P = this.cm.plan; if (!P || !this.bars.length) return;
      const g = this.g, sym = this.cm.symbol;
      const last = this.bars[this.bars.length - 1];
      let x0 = this.x(last.time); if (x0 == null) return;
      x0 = Math.max(0, Math.min(x0 + 8, this.w - 150));
      const x1 = this.w - 2, W = x1 - x0;
      const Y = (p) => this.y(p);
      const yHi = Y(P.buyHigh), yLo = Y(P.buyLow), yS = Y(P.stop), yT1 = Y(P.t1), yT2 = Y(P.t2);
      if ([yHi, yLo, yS].some((v) => v == null)) return;
      const clampY = (y) => Math.max(10, Math.min(this.h - 10, y));
      const rect = (ya, yb, fill) => { if (ya == null || yb == null) return; g.fillStyle = fill; g.fillRect(x0, Math.min(ya, yb), W, Math.abs(yb - ya)); };
      const hline = (y, color, dash, from = x0 - 70) => { if (y == null) return; g.strokeStyle = color; g.lineWidth = 1.2; g.setLineDash(dash); g.beginPath(); g.moveTo(Math.max(0, from), y); g.lineTo(x1, y); g.stroke(); g.setLineDash([]); };
      // vùng lỗ (đỏ), vùng lãi (xanh), vùng mua (xanh dương)
      rect(yLo, yS, 'rgba(239,68,68,.13)');
      rect(yHi, yT2 != null ? yT2 : yT1, 'rgba(0,192,96,.10)');
      rect(yHi, yLo, 'rgba(56,189,248,.25)');
      hline(yS, 'rgba(239,68,68,.9)', [5, 3]);
      hline(yT1, 'rgba(0,192,96,.9)', [5, 3]);
      hline(yT2, 'rgba(0,192,96,.6)', [2, 3]);
      g.strokeStyle = P.color; g.lineWidth = 1.5; g.strokeRect(x0, Math.min(yHi, yLo), W, Math.abs(yLo - yHi) || 1);
      const pct = (v) => U.pct((v / P.entry - 1) * 100, 1);
      const lab = (y, text, bg, fg = '#fff') => { if (y == null) return; this.label(text, x1 - 2, clampY(y), bg, fg, 'right'); };
      lab(yT2, `MT2 ${U.price(P.t2, sym)} (${pct(P.t2)})${yT2 < 10 ? ' ↑' : ''}`, 'rgba(0,150,80,.85)');
      lab(yT1, `MT1 ${U.price(P.t1, sym)} (${pct(P.t1)})`, 'rgba(0,170,85,.95)');
      lab((yHi + yLo) / 2, `Vùng mua ${U.price(P.buyLow, sym)}–${U.price(P.buyHigh, sym)}`, 'rgba(14,116,144,.95)');
      lab(yS, `Cắt lỗ ${U.price(P.stop, sym)} (${pct(P.stop)})`, 'rgba(220,38,38,.95)');
      // tiêu đề kế hoạch
      const top = clampY(yS + 24);
      const head = `${P.abbr} · ${P.action} ${P.score100}/100 · R:R 1:${U.num(P.rr, 1)}${P.weight ? ` · Tỷ trọng ${U.num(P.weight, 1)}% ≈ ${U.num(P.shares)} cp` : ''}`;
      this.label(head, x1 - 2, top, P.cls === 'up' ? 'rgba(0,192,96,.9)' : P.cls === 'down' ? 'rgba(239,68,68,.9)' : 'rgba(245,158,11,.92)', '#0b1220', 'right');
    }

    label(text, x, y, bg, fg = '#0b1220', align = 'left') {
      const g = this.g; g.font = '11px JetBrains Mono, monospace';
      const w = g.measureText(text).width + 10;
      const lx = align === 'right' ? x - w : x;
      g.fillStyle = bg; g.beginPath(); g.roundRect ? g.roundRect(lx, y - 9, w, 18, 4) : g.rect(lx, y - 9, w, 18); g.fill();
      g.fillStyle = fg; g.textBaseline = 'middle'; g.fillText(text, lx + 5, y + 0.5);
    }

    drawItem(it, sel) {
      const g = this.g; const geo = this.geom(it); if (!geo) return;
      const sym = this.cm.symbol; const col = it.color || DEF_COLOR[it.type] || '#38bdf8';
      g.lineWidth = sel ? 2 : 1.5; g.strokeStyle = col; g.setLineDash([]);
      if (it.type === 'hline') {
        g.beginPath(); g.moveTo(0, geo.y); g.lineTo(this.w, geo.y); g.stroke();
        this.label(U.price(it.a.p, sym), this.w - 2, geo.y, col, '#0b1220', 'right');
      } else if (it.type === 'trend') {
        g.beginPath(); g.moveTo(geo.x1, geo.y1); g.lineTo(geo.x2, geo.y2); g.stroke();
        if (sel && it.b) { const pc = (it.b.p / it.a.p - 1) * 100; this.label(U.pct(pc), geo.x2 + 6, geo.y2, 'rgba(56,189,248,.9)'); }
      } else if (it.type === 'rect') {
        g.fillStyle = 'rgba(167,139,250,.12)'; g.fillRect(Math.min(geo.x1, geo.x2), Math.min(geo.y1, geo.y2), Math.abs(geo.x2 - geo.x1), Math.abs(geo.y2 - geo.y1));
        g.strokeRect(Math.min(geo.x1, geo.x2), Math.min(geo.y1, geo.y2), Math.abs(geo.x2 - geo.x1), Math.abs(geo.y2 - geo.y1));
      } else if (it.type === 'fib') {
        const xl = Math.min(geo.x1, geo.x2), xr = Math.max(geo.x1, geo.x2, this.w - 90);
        FIB.forEach((f, k) => {
          const p = it.b.p + (it.a.p - it.b.p) * f; const y = this.y(p); if (y == null) return;
          g.strokeStyle = FIB_COL[k]; g.lineWidth = 1; g.setLineDash(f === 0 || f === 1 ? [] : [4, 3]);
          g.beginPath(); g.moveTo(xl, y); g.lineTo(xr, y); g.stroke();
          g.setLineDash([]); g.fillStyle = FIB_COL[k]; g.font = '10px JetBrains Mono, monospace'; g.textBaseline = 'bottom';
          g.fillText(`${f.toFixed(3)} (${U.price(p, sym)})`, xl + 4, y - 2);
        });
        g.strokeStyle = 'rgba(148,163,184,.5)'; g.setLineDash([2, 3]); g.beginPath(); g.moveTo(geo.x1, geo.y1); g.lineTo(geo.x2, geo.y2); g.stroke(); g.setLineDash([]);
      } else if (it.type === 'measure') {
        const upDir = it.b.p >= it.a.p; const c = upDir ? 'rgba(34,197,94,' : 'rgba(239,68,68,';
        g.fillStyle = c + '.15)'; g.strokeStyle = c + '.8)';
        const x = Math.min(geo.x1, geo.x2), y = Math.min(geo.y1, geo.y2), w = Math.abs(geo.x2 - geo.x1), h = Math.abs(geo.y2 - geo.y1);
        g.fillRect(x, y, w, h); g.strokeRect(x, y, w, h);
        g.beginPath(); g.moveTo(geo.x1, geo.y1); g.lineTo(geo.x2, geo.y2); g.stroke();
        const nb = Math.round(this.timeToLogical(it.b.t) - this.timeToLogical(it.a.t));
        const d = it.b.p - it.a.p;
        this.label(`${U.signed(d, U.isIndex(sym) ? 2 : 0)} (${U.pct((d / it.a.p) * 100)}) · ${Math.abs(nb)} nến`, x + w / 2 - 70, upDir ? y - 14 : y + h + 14, c + '.95)', '#fff');
      } else if (it.type === 'text') {
        g.font = '12px JetBrains Mono, monospace';
        g.fillStyle = 'rgba(15,23,42,.85)'; g.fillRect(geo.x - 4, geo.y - 16, geo.tw + 12, 22);
        g.strokeStyle = sel ? '#38bdf8' : 'rgba(148,163,184,.5)'; g.lineWidth = 1; g.strokeRect(geo.x - 4, geo.y - 16, geo.tw + 12, 22);
        g.fillStyle = col; g.textBaseline = 'middle'; g.fillText(it.text, geo.x + 2, geo.y - 5);
      }
      if (sel && geo.handles) {
        g.fillStyle = '#0b1220'; g.strokeStyle = '#38bdf8'; g.lineWidth = 1.5;
        geo.handles.forEach(([hx, hy]) => { g.beginPath(); g.arc(hx, hy, 4.5, 0, Math.PI * 2); g.fill(); g.stroke(); });
      }
    }
  }

  window.DrawingLayer = DrawingLayer;
})();
