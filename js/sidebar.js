/* =====================================================================
 * THANH BÊN PHẢI: Tổng quan mã · Mức giá (volume profile) · Sự kiện quyền
 *                 · Danh mục theo dõi · Ghi chú cá nhân
 * ===================================================================== */
(function () {
  const TABS = [
    ['decision', 'Bảng quyết định — Hội đồng Agent', 'zap'],
    ['info', 'Tổng quan mã', 'info'],
    ['levels', 'Mức giá (phân bổ khối lượng)', 'bars'],
    ['events', 'Sự kiện quyền: cổ tức, phát hành, thưởng', 'calendar'],
    ['watch', 'Danh mục theo dõi', 'star'],
    ['notes', 'Ghi chú cá nhân', 'note'],
  ];

  class Sidebar {
    constructor(root, app) {
      this.root = root; this.app = app;
      this.tab = U.store.get('sideTabV2', 'decision');
      this.open = U.store.get('sideOpen', true);
      this.vpBars = 120;
      this.quotes = {};
      root.innerHTML = `
        <div class="rail">
          ${TABS.map(([id, t, ic]) => `<button data-side="${id}" title="${t}">${U.icon(ic, 17)}</button>`).join('')}
          <span class="grow"></span>
          <button data-side="toggle" title="Đóng / mở khung thông tin">${U.icon('panel', 17)}</button>
        </div>
        <div class="side-panel"><div class="side-head"></div><div class="side-body"></div></div>`;
      this.panel = U.$('.side-panel', root);
      this.body = U.$('.side-body', root);
      U.$('.rail', root).onclick = (e) => {
        const b = e.target.closest('[data-side]'); if (!b) return;
        const id = b.dataset.side;
        if (id === 'toggle' || (id === this.tab && this.open)) this.open = !this.open;
        else { this.tab = id; this.open = true; }
        U.store.set('sideTabV2', this.tab); U.store.set('sideOpen', this.open);
        this.render();
      };
      root.addEventListener('click', (e) => this.onClick(e));
      root.addEventListener('input', (e) => this.onInput(e));
      root.addEventListener('change', (e) => { if (e.target.matches('[data-vp]')) { this.vpBars = +e.target.value; this.render(); } });
      root.addEventListener('keydown', (e) => { if (e.target.matches('[data-watch-add]') && e.key === 'Enter') this.addWatch(e.target.value); });
    }

    setData(d) { this.d = d; this.render(); }

    render() {
      this.root.classList.toggle('closed', !this.open);
      U.$$('.rail [data-side]', this.root).forEach((b) => b.classList.toggle('on', this.open && b.dataset.side === this.tab));
      if (!this.open) { setTimeout(() => this.app.chart && this.app.chart.drawings.resize(), 50); return; }
      const t = TABS.find((x) => x[0] === this.tab);
      U.$('.side-head', this.root).innerHTML = `${U.icon(t[2], 14)} ${t[1]}`;
      try { this.body.innerHTML = this[this.tab + 'Html'](); } catch (e) { console.error(e); this.body.innerHTML = `<div class="empty">${U.esc(e.message)}</div>`; }
      setTimeout(() => this.app.chart && this.app.chart.drawings.resize(), 50);
    }

    decisionHtml() { return DecisionUI.panel(this.app); }

    infoHtml() {
      const d = this.d; if (!d) return '<div class="empty">Đang tải…</div>';
      const s = d.symbol, q = d.quote, r = d.ratios, info = d.info || {}, prof = d.profile;
      const daily = d.daily || [];
      const y = daily.slice(-252);
      const hi52 = y.length ? Math.max(...y.map((b) => b.high)) : null, lo52 = y.length ? Math.min(...y.map((b) => b.low)) : null;
      const last = q ? q.close : daily.length ? daily[daily.length - 1].close : null;
      const ch = q ? q.change : null, pct = q ? q.pct : null;
      const P = (v) => U.price(v, s);
      return `
        <div class="q-head">
          <div><div class="q-sym">${U.esc(s)} <span class="tag">${U.esc((info.floor || (q && q.exchange) || '').toString())}</span>${info.indexCode ? `<span class="tag">${U.esc(info.indexCode)}</span>` : ''}</div>
          <div class="q-name">${U.esc(info.companyName || info.shortName || '')}</div></div>
          <button class="icon-btn star ${this.app.state.watchlist.includes(s) ? 'on' : ''}" data-act="star" title="Thêm/bỏ khỏi danh mục theo dõi">${U.icon('star', 18)}</button>
        </div>
        <div class="q-price ${U.cls(ch)}">${P(last)} <small>${U.signed(ch, U.isIndex(s) ? 2 : 0)} (${U.pct(pct)})</small></div>
        ${q && q.ceil ? `<div class="trio"><div class="ceil">Trần<b>${P(q.ceil)}</b></div><div class="refb">TC<b>${P(q.ref)}</b></div><div class="floorb">Sàn<b>${P(q.floor)}</b></div></div>` : ''}
        <div class="kvs">
          ${q ? `<div class="kv"><span>Mở/Cao/Thấp</span><b>${P(q.open)} / ${P(q.high)} / ${P(q.low)}</b></div>
          <div class="kv"><span>KL khớp</span><b>${U.vol(q.volume)}</b></div>
          ${q.value ? `<div class="kv"><span>Giá trị GD</span><b>${U.bil(q.value)}</b></div>` : ''}
          ${q.time ? `<div class="kv"><span>Cập nhật</span><b>${U.esc(q.date || '')} ${U.esc(q.time || '')}</b></div>` : ''}` : ''}
          <div class="kv"><span>Cao / thấp 52 tuần</span><b>${P(hi52)} / ${P(lo52)}</b></div>
          ${last && hi52 ? `<div class="kv"><span>Cách đỉnh 52 tuần</span><b class="${U.cls(last - hi52)}">${U.pct((last / hi52 - 1) * 100, 1)}</b></div>` : ''}
          ${r ? `<div class="kv"><span>P/E · P/B</span><b>${U.num(r.pe, 2)} · ${U.num(r.pb, 2)}</b></div>
          <div class="kv"><span>EPS 4 quý · BVPS</span><b>${U.num(r.eps, 0)} · ${U.num(r.bvps, 0)}</b></div>
          <div class="kv"><span>Vốn hoá</span><b>${U.bil(r.marketCap, 0)}</b></div>` : ''}
          ${info.listedDate ? `<div class="kv"><span>Ngày niêm yết</span><b>${U.esc(info.listedDate)}</b></div>` : ''}
        </div>
        ${prof && prof.vnSummary ? `<details class="prof"><summary>Giới thiệu doanh nghiệp</summary><p>${U.esc(prof.vnSummary)}</p>
          ${prof.website ? `<p><a href="${U.esc(prof.website)}" target="_blank" rel="noopener">${U.esc(prof.website)}</a></p>` : ''}</details>` : ''}`;
    }

    levelsHtml() {
      const d = this.d; if (!d || !d.daily || !d.daily.length) return '<div class="empty">Chưa có dữ liệu</div>';
      const s = d.symbol; const bars = d.daily.slice(-this.vpBars);
      const lo = Math.min(...bars.map((b) => b.low)), hi = Math.max(...bars.map((b) => b.high));
      const N = 24, step = (hi - lo) / N || 1; const bins = new Array(N).fill(0);
      // chia khối lượng mỗi nến đều cho các mức giá trong biên độ nến đó
      for (const b of bars) {
        const a = Math.max(0, Math.floor((b.low - lo) / step)), z = Math.min(N - 1, Math.floor((b.high - lo) / step));
        for (let k = a; k <= z; k++) bins[k] += b.volume / (z - a + 1);
      }
      const mx = Math.max(...bins); const poc = bins.indexOf(mx);
      const total = bins.reduce((a, v) => a + v, 0);
      // vùng giá trị 70%
      const order = bins.map((v, k) => [v, k]).sort((a, b) => b[0] - a[0]); let acc = 0; const va = new Set();
      for (const [v, k] of order) { if (acc >= total * 0.7) break; acc += v; va.add(k); }
      const last = bars[bars.length - 1].close; const cur = Math.min(N - 1, Math.max(0, Math.floor((last - lo) / step)));
      return `
        <div class="toolbar-line"><span class="muted">Số phiên:</span><select class="input sm" data-vp>${[20, 60, 120, 250].map((n) => `<option ${n === this.vpBars ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
        <div class="vp">${bins.map((v, k) => k).reverse().map((k) => `
          <div class="vp-row ${k === poc ? 'poc' : ''} ${k === cur ? 'cur' : ''} ${va.has(k) ? 'va' : ''}">
            <span class="vp-p">${U.price(lo + step * (k + 0.5), s)}</span>
            <span class="vp-bar"><i style="width:${(bins[k] / mx * 100).toFixed(1)}%"></i></span>
            <span class="vp-v">${U.vol(bins[k])}</span></div>`).join('')}</div>
        <div class="note"><b class="ref">POC</b> = mức giá khớp nhiều nhất (${U.price(lo + step * (poc + 0.5), s)}); vùng tô đậm là vùng giá trị 70% khối lượng; dòng viền xanh là giá hiện tại.</div>`;
    }

    eventsHtml() {
      const ev = (this.d && this.d.events) || null;
      if (!ev) return '<div class="empty">Đang tải…</div>';
      if (!ev.length) return '<div class="empty">Không có sự kiện quyền.</div>';
      const today = U.todayISO();
      return `<div class="ev-list">${ev.slice(0, 40).map((x) => {
        const date = x.effectiveDate || x.disclosureDate || '';
        return `<div class="ev ${date >= today ? 'future' : ''}"><div class="ev-d">${U.esc(date.split('-').reverse().join('/'))}</div>
          <div><b>${U.esc(x.typeDesc || x.type || '')}</b><div class="muted">${U.esc(x.note || '')}</div></div></div>`;
      }).join('')}</div><div class="note">Ngày hiển thị là ngày giao dịch không hưởng quyền (GDKHQ) hoặc ngày hiệu lực.</div>`;
    }

    watchHtml() {
      const list = this.app.state.watchlist;
      return `
        <div class="toolbar-line"><input class="input sm wide" data-watch-add placeholder="Thêm mã, Enter"><button class="btn sm primary" data-act="watch-add">${U.icon('plus', 13)}</button></div>
        <div class="watch">${list.map((s) => {
          const q = this.quotes[s]; const d = this.app.wlDec && this.app.wlDec[s];
          const hz = d && d.horizons ? ['short', 'medium', 'long'].map((k) => d.horizons[k]).filter(Boolean) : [];
          return `<div class="w-row" data-open="${s}"><b>${s}</b><span class="${q ? U.cls(q.change) : ''}">${q ? U.price(q.close, s) : '…'}</span>
            <span class="${q ? U.cls(q.change) : ''}">${q ? U.pct(q.pct) : ''}</span><button class="icon-btn xs" data-act="watch-del" data-sym="${s}" title="Bỏ khỏi danh mục">${U.icon('x', 12)}</button>
            <span class="w-hz">${hz.length ? hz.map((h) => `<span class="pill ${h.cls}" title="${h.label}: ${h.action} (${h.score100}/100)">${h.abbr} ${h.score100}</span>`).join('') : '<span class="muted small">đang phân tích…</span>'}</span></div>`;
        }).join('') || '<div class="empty">Danh mục trống</div>'}</div>
        <div class="note">Bấm vào mã để mở biểu đồ. NH/TH/DH là điểm đồng thuận của Hội đồng Agent (0–100); giá và điểm tự cập nhật mỗi phút trong giờ giao dịch, kèm cảnh báo khi hành động thay đổi.</div>`;
    }

    notesHtml() {
      const s = this.d ? this.d.symbol : this.app.state.symbol;
      const txt = U.store.get('note.' + s, '');
      return `<textarea class="input notes" data-note="${s}" placeholder="Ghi chú riêng cho mã ${s}: kế hoạch mua/bán, điểm cắt lỗ, lý do…">${U.esc(txt)}</textarea>
        <div class="note">Ghi chú tự lưu trong trình duyệt này, theo từng mã.</div>`;
    }

    async refreshQuotes() {
      try { this.quotes = await DataAPI.quotes(this.app.state.watchlist); } catch (e) { /* */ }
      if (this.tab === 'watch' && this.open) this.render();
      return this.quotes;
    }

    addWatch(v) {
      const syms = String(v || '').toUpperCase().split(/[\s,;]+/).filter((x) => /^[A-Z0-9]{2,10}$/.test(x));
      if (!syms.length) return;
      const st = this.app.state; syms.forEach((s) => { if (!st.watchlist.includes(s)) st.watchlist.push(s); });
      this.app.saveState(); this.refreshQuotes(); this.render(); this.app.renderTape();
    }

    onClick(e) {
      const hzb = e.target.closest('[data-dec-hz]');
      if (hzb) { this.app.sideHz = hzb.dataset.decHz; this.render(); return; }
      const b = e.target.closest('[data-act]');
      if (b) {
        const st = this.app.state;
        if (b.dataset.act === 'dec-draw') { this.app.setPlanHorizon(b.dataset.hz); return; }
        if (b.dataset.act === 'dec-settings') { DecisionUI.settings(this.app); return; }
        if (b.dataset.act === 'dec-council') { this.app.go('council'); return; }
        if (b.dataset.act === 'dec-paper') { this.app.paperFromDecision(b.dataset.hz); return; }
        if (b.dataset.act === 'watch-del') { e.stopPropagation(); st.watchlist = st.watchlist.filter((x) => x !== b.dataset.sym); this.app.saveState(); this.render(); this.app.renderTape(); return; }
        if (b.dataset.act === 'watch-add') { this.addWatch(U.$('[data-watch-add]', this.root).value); return; }
        if (b.dataset.act === 'star') {
          const s = this.d.symbol; st.watchlist = st.watchlist.includes(s) ? st.watchlist.filter((x) => x !== s) : [...st.watchlist, s];
          this.app.saveState(); this.refreshQuotes(); this.render(); this.app.renderTape(); return;
        }
      }
      const r = e.target.closest('[data-open]'); if (r) this.app.openSymbol(r.dataset.open);
    }
    onInput(e) { if (e.target.matches('[data-note]')) U.store.set('note.' + e.target.dataset.note, e.target.value); }
  }

  window.Sidebar = Sidebar;
})();
