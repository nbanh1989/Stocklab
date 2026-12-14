/* =====================================================================
 * GIAO DIỆN "RÀ SOÁT & TỐI ƯU" + "SỔ KHUYẾN NGHỊ THỰC TẾ"
 * Dùng chung cho bản máy tính (tab trong phần Phân tích mã) và bản điện thoại.
 * ===================================================================== */
(function () {
  const P = (v) => (v == null || !isFinite(v) ? '—' : U.num(v, 1));
  const pct = (v, d = 1) => (v == null || !isFinite(v) ? '—' : U.pct(v, d));
  const winCell = (s) => (!s || !s.n ? '—' : `<b class="${s.win >= 50 ? 'up' : 'down'}">${U.num(s.win, 0)}%</b><small> (${U.num(s.winLo, 0)}–${U.num(s.winHi, 0)}%)</small>`);
  const wsLabel = (w) => (Agents.WEIGHT_SETS[w] || Agents.WEIGHT_SETS.balanced).label;
  const dmy = (iso) => (iso ? iso.split('-').reverse().join('/') : '');

  const R = {};

  R.statusLine = () => {
    const t = Optimizer.get();
    if (!t) return '<div class="rv-status">Đang dùng: <b>thông số mặc định</b> của Hội đồng Agent.</div>';
    const ks = Object.keys(t.horizons || {});
    return `<div class="rv-status on">Đang dùng: <b>thông số tối ưu ngày ${dmy(t.date)}</b> (rổ ${U.esc(t.scope)}, ${t.nSymbols} mã) cho ${ks.length ? ks.map((k) => Agents.HORIZONS[k].label).join(', ') : 'không kỳ hạn nào (giữ mặc định)'} · hiệu lực từ phiên <b>${dmy(t.effectiveFrom)}</b>
      <button class="btn xs ghost" data-rv="reset">Khôi phục mặc định</button></div>`;
  };

  R.html = (app, compact) => {
    const rv = app.review || {}; const res = rv.res || Optimizer.lastResults();
    const scope = U.store.get('reviewScope', 'VN30');
    const prog = rv.running ? `<div class="rv-prog"><i style="width:${rv.total ? (rv.done / rv.total) * 100 : 5}%"></i></div><div class="muted small">${U.esc(rv.label || '')} ${rv.total ? `${rv.done}/${rv.total}` : ''}</div>` : '';
    return `
      ${window.SetupsUI ? SetupsUI.reviewHtml(app, compact) : ''}
      <h4 class="rv-h">${U.icon('refresh', 14)} Rà soát & tối ưu thông số Hội đồng</h4>
      <div class="toolbar-line">
        <label>Rổ mã:</label>
        <select class="input sm" data-rv-scope>
          <option value="VN30" ${scope === 'VN30' ? 'selected' : ''}>VN30 (khuyên dùng)</option>
          <option value="WATCH" ${scope === 'WATCH' ? 'selected' : ''}>Danh mục theo dõi</option>
          <option value="CURRENT" ${scope === 'CURRENT' ? 'selected' : ''}>Chỉ mã đang xem</option>
        </select>
        <button class="btn sm primary" data-rv="run" ${rv.running ? 'disabled' : ''}>${U.icon('refresh', 13)} ${rv.running ? 'Đang rà soát…' : 'Rà soát & tối ưu'}</button>
        ${rv.error ? `<span class="down small">${U.esc(rv.error)}</span>` : ''}
      </div>
      ${prog}
      ${R.statusLine()}
      ${DataAPI.demo ? '<div class="note"><b class="ref">Đang dùng dữ liệu mẫu</b>: kết quả rà soát chỉ để xem thử cách hoạt động, không được dùng để áp dụng.</div>' : ''}
      ${res ? R.results(app, res, compact) : `<div class="empty">Bấm <b>Rà soát & tối ưu</b> để duyệt lại toàn bộ tín hiệu mua/bán ~10 năm của rổ mã, tính xác suất thắng/thua và dò thông số tốt hơn cho các khuyến nghị từ phiên tới.<br><small>Mất khoảng 20–60 giây với VN30.</small></div>`}
      ${R.journal(app, compact)}`;
  };

  R.results = (app, res, compact) => {
    const H = Object.entries(res.horizons);
    const cards = H.map(([k, r]) => {
      const hz = Agents.HORIZONS[k]; const d = r.def, b = r.best;
      const row = (label, f) => `<tr><td>${label}</td><td>${f(d && d.oos)}</td>${b ? `<td>${f(b.is)}</td><td>${f(b.oos)}</td>` : '<td>—</td><td>—</td>'}</tr>`;
      const ch = b ? [
        b.p.entry !== hz.entry ? `Ngưỡng mua ${Math.round((hz.entry + 100) / 2)} → <b>${Math.round((b.p.entry + 100) / 2)}</b>/100` : '',
        b.p.exit !== hz.exit ? `Ngưỡng bán ${Math.round((hz.exit + 100) / 2)} → <b>${Math.round((b.p.exit + 100) / 2)}</b>/100` : '',
        b.p.stopAtr !== hz.stopAtr ? `Cắt lỗ ${hz.stopAtr} → <b>${b.p.stopAtr}</b> × ATR` : '',
        b.p.marketMin != null ? '<b>Chỉ mua khi thị trường chung không xấu</b>' : '',
        b.p.wset !== 'balanced' ? `Trọng số: <b>${wsLabel(b.p.wset)}</b>` : '',
      ].filter(Boolean) : [];
      const o = (r.accepted ? b : d) && (r.accepted ? b.oos : d.oos);
      const bar = o && o.n ? `<div class="wl-bar" title="Ngoài mẫu: ${U.num(o.win, 0)}% lệnh thắng"><i class="w" style="width:${o.win}%">${U.num(o.win, 0)}% thắng</i><i class="l" style="width:${100 - o.win}%">${U.num(100 - o.win, 0)}% thua</i></div>` : '';
      return `
        <section class="card hz-card" style="--hc:${hz.color}">
          <h4 style="color:${hz.color}">${hz.label} <span class="pill ${r.accepted ? 'up' : 'ref'}">${r.accepted ? 'ÁP DỤNG TỐI ƯU' : 'GIỮ MẶC ĐỊNH'}</span></h4>
          ${bar}
          <div class="scroll"><table class="tbl rv">
            <thead><tr><th></th><th>Mặc định<br><small>ngoài mẫu</small></th><th>Tối ưu<br><small>trong mẫu</small></th><th>Tối ưu<br><small>ngoài mẫu</small></th></tr></thead>
            <tbody>
              ${row('Số lệnh', (s) => (s ? s.n : '—'))}
              ${row('Xác suất thắng (KTC 95%)', winCell)}
              ${row('TB lệnh thắng', (s) => (s && s.n ? `<span class="up">${pct(s.avgWin)}</span>` : '—'))}
              ${row('TB lệnh thua', (s) => (s && s.n ? `<span class="down">${pct(s.avgLoss)}</span>` : '—'))}
              ${row('Kỳ vọng / lệnh', (s) => (s && s.n ? `<b class="${U.cls(s.exp)}">${pct(s.exp, 2)}</b>` : '—'))}
              ${row('Hệ số lãi', (s) => (s && s.n ? U.num(s.pf, 2) : '—'))}
              ${row('Chạm MT1 trước cắt lỗ', (s) => (s && s.n ? U.num(s.pT1, 0) + '%' : '—'))}
              ${row('Bị cắt lỗ', (s) => (s && s.n ? U.num(s.stopRate, 0) + '%' : '—'))}
              ${row('Số phiên giữ TB', (s) => (s && s.n ? U.num(s.avgBars, 0) : '—'))}
            </tbody></table></div>
          ${ch.length ? `<div class="rv-ch">${ch.map((x) => `<div>• ${x}</div>`).join('')}</div>` : ''}
          <div class="note">${U.esc(r.reason)}</div>
        </section>`;
    }).join('');
    const fit = Object.entries(res.fit || {}).sort((a, b) => ((b[1].medium || {}).exp || -99) - ((a[1].medium || {}).exp || -99));
    const fc = (f) => (!f || !f.n ? '<td class="muted">—</td>' : `<td class="${f.n >= 8 && f.exp < 0 ? 'bad' : ''}"><b class="${U.cls(f.exp)}">${pct(f.exp)}</b><small> · ${U.num(f.win, 0)}% · ${f.n}L</small></td>`);
    return `
      <div class="note">Rà soát ngày ${dmy(res.date)} · ${res.symbols.length} mã · chia thời gian 70% đầu để dò thông số (trong mẫu), 30% gần nhất để kiểm tra (ngoài mẫu). Đã trừ phí, thuế, nắm giữ tối thiểu T+2; lệnh khớp ở giá mở cửa phiên sau tín hiệu.</div>
      <div class="an-grid">${cards}</div>
      <div class="dec-btns">
        <button class="btn primary" data-rv="apply" ${DataAPI.demo ? 'disabled' : ''}>Áp dụng cho khuyến nghị từ phiên ${dmy(res.effectiveFrom)}</button>
        <span class="muted small">Chỉ những kỳ hạn "Áp dụng tối ưu" thay đổi thông số; mọi kỳ hạn đều dùng bảng "độ hợp" bên dưới để giảm 50% tỷ trọng ở mã lịch sử kém.</span>
      </div>
      ${compact ? '' : `<section class="card"><h4>${U.icon('grid', 14)} Độ hợp của từng mã với hệ thống (toàn bộ lịch sử, thông số sẽ dùng)</h4>
        <div class="scroll"><table class="tbl fit"><thead><tr><th>Mã</th><th>Ngắn hạn</th><th>Trung hạn</th><th>Dài hạn</th></tr></thead><tbody>
        ${fit.map(([s, f]) => `<tr data-open="${s}"><td><b>${s}</b></td>${fc(f.short)}${fc(f.medium)}${fc(f.long)}</tr>`).join('')}
        </tbody></table></div>
        <div class="note">Mỗi ô: kỳ vọng/lệnh · tỷ lệ thắng · số lệnh. Ô đỏ = có từ 8 lệnh trở lên mà kỳ vọng âm → khuyến nghị cho mã đó ở kỳ hạn này tự giảm 50% tỷ trọng.</div></section>`}`;
  };

  R.journal = (app, compact) => {
    const list = Journal.all().slice().sort((a, b) => b.t - a.t || (b.logged || 0) - (a.logged || 0));
    const st = Journal.stats(list);
    const S = Journal.STATUS;
    return `
      <section class="card">
        <h4>${U.icon('note', 14)} Sổ khuyến nghị thực tế <small class="muted">(tự ghi từ hôm nay, tự chấm khi có nến mới)</small></h4>
        <div class="an-grid">${Object.entries(st).map(([k, s]) => { const hz = Agents.HORIZONS[k]; return `
          <div class="sub-card"><div class="mini-h" style="color:${hz.color}">${hz.label}</div>
            <div class="kv"><span>Khuyến nghị / đã đóng</span><b>${s.total} / ${s.closed}</b></div>
            <div class="kv"><span>Đạt MT1 · Cắt lỗ · Hết hạn</span><b><span class="up">${s.win}</span> · <span class="down">${s.loss}</span> · ${s.expired}</b></div>
            <div class="kv"><span>Tỷ lệ thắng thực tế</span><b class="${s.winRate >= 50 ? 'up' : s.winRate == null ? '' : 'down'}">${s.winRate == null ? 'chưa có' : U.num(s.winRate, 0) + '%'}</b></div>
            <div class="kv"><span>Lãi/lỗ TB mỗi lệnh</span><b class="${U.cls(s.avg)}">${pct(s.avg)}</b></div>
            <div class="kv"><span>Chờ khớp · Đang mở · Không khớp</span><b>${s.pending} · ${s.open} · ${s.nofill}</b></div></div>`; }).join('')}</div>
        ${list.length ? `<div class="scroll"><table class="tbl jr"><thead><tr><th>Phiên</th><th>Mã</th><th>Kỳ hạn</th><th>KN</th><th>Vùng mua</th><th>Cắt lỗ</th><th>MT1</th><th>Trạng thái</th><th>KQ</th></tr></thead><tbody>
          ${list.slice(0, compact ? 20 : 60).map((e) => `<tr data-open="${e.sym}"><td>${U.dateShort(e.t)}${e.tentative ? ' ⏳' : ''}</td><td><b>${e.sym}</b></td><td style="color:${Agents.HORIZONS[e.hz].color}">${Agents.HORIZONS[e.hz].abbr}</td>
            <td class="up">${e.action === 'MUA MẠNH' ? 'MUA+' : 'MUA'} <small>${e.score}</small></td><td>${U.price(e.buyLow, e.sym)}–${U.price(e.buyHigh, e.sym)}</td><td class="down">${U.price(e.stop, e.sym)}</td><td class="up">${U.price(e.t1, e.sym)}</td>
            <td><span class="pill ${S[e.status].cls}">${S[e.status].label}</span></td><td class="${U.cls(e.ret != null ? e.ret : e.unreal)}">${e.ret != null ? pct(e.ret) : e.unreal != null ? `<small>${pct(e.unreal)}</small>` : ''}</td></tr>`).join('')}
          </tbody></table></div>
          <div class="dec-btns"><button class="btn xs ghost" data-rv="jcsv">Xuất CSV</button><button class="btn xs ghost" data-rv="jclear">Xoá sổ</button></div>`
        : '<div class="empty">Chưa có khuyến nghị nào. Sổ tự ghi khi Hội đồng Agent cho MUA ở mã bạn xem và các mã trong danh mục theo dõi.</div>'}
        <div class="note">Quy tắc chấm: khớp khi giá về vùng mua trong ${'5/10/20'} phiên (NH/TH/DH); sau T+2, chạm MT1 = thắng, chạm cắt lỗ = thua (cùng phiên thì tính thua), quá ${'20/120/250'} phiên = hết hạn. Đã trừ phí và thuế theo cài đặt Vốn & rủi ro.</div>
      </section>`;
  };

  R.run = async (app) => {
    if (app.review && app.review.running) return;
    const scope = U.store.get('reviewScope', 'VN30');
    let syms = scope === 'VN30' ? await DataAPI.indexMembers('VN30') : scope === 'WATCH' ? app.state.watchlist : [app.state.symbol];
    syms = [...new Set(syms.filter((s) => !U.isIndex(s)))].slice(0, 60);
    app.review = { running: true, label: 'Bắt đầu', done: 0, total: 0 };
    const redraw = () => app.renderReview && app.renderReview();
    redraw();
    try {
      const res = await Optimizer.run({ symbols: syms, risk: app.state.risk, scope: scope === 'VN30' ? 'VN30' : scope === 'WATCH' ? 'Danh mục' : syms[0],
        onProgress: (label, done, total) => { app.review.label = label; app.review.done = done; app.review.total = total; redraw(); } });
      app.review = { running: false, res };
      Optimizer.saveResults(res);
      U.toast('Rà soát xong: ' + Object.values(res.horizons).filter((h) => h.accepted).length + '/3 kỳ hạn có thông số tốt hơn', 'ok', 4000);
    } catch (e) { console.error(e); app.review = { running: false, error: e.message }; }
    redraw();
  };

  // Xử lý nút bấm (gọi từ panels.js hoặc mobile.js)
  R.onClick = async (app, e) => {
    const b = e.target.closest('[data-rv]'); if (!b) return false;
    const a = b.dataset.rv;
    if (a === 'run') R.run(app);
    if (a === 'apply') {
      const res = (app.review && app.review.res) || Optimizer.lastResults(); if (!res) return true;
      Optimizer.apply(res); U.toast(`Đã áp dụng thông số tối ưu, hiệu lực từ phiên ${dmy(res.effectiveFrom)}`, 'ok', 4000);
      app.recomputeDecision && app.recomputeDecision(); app.renderReview && app.renderReview();
    }
    if (a === 'reset' && await U.confirm('Quay về thông số mặc định của Hội đồng Agent?')) { Optimizer.reset(); app.recomputeDecision && app.recomputeDecision(); app.renderReview && app.renderReview(); }
    if (a === 'jcsv') U.download(`so_khuyen_nghi_${U.todayISO()}.csv`, Journal.csv(), 'text/csv;charset=utf-8');
    if (a === 'jclear' && await U.confirm('Xoá toàn bộ sổ khuyến nghị thực tế? Không thể hoàn tác.', 'Xoá', true)) { Journal.save([]); app.renderReview && app.renderReview(); }
    return true;
  };

  window.ReviewUI = R;
})();
