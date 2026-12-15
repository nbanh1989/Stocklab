/* =====================================================================
 * GIAO DIỆN TÀI KHOẢN ẢO: Tự giao dịch · Robot · So sánh hiệu quả
 * Dùng chung cho máy tính (tab "Tài khoản ảo") và điện thoại (màn "Tài khoản").
 * ===================================================================== */
(function () {
  const HZ = Paper.HZ, KEYS = Paper.HZ_KEYS;
  // ≥ 1 tỷ hiển thị theo triệu (VD 1.002 tr) để tránh nhầm dấu phẩy thập phân
  const money = (v) => (v == null || !isFinite(v) ? '—' : Math.abs(v) >= 1e8 ? U.num(v / 1e6, 0) + ' tr' : Math.abs(v) >= 1e6 ? U.num(v / 1e6, 1) + ' tr' : U.num(v, 0) + ' đ');
  const sMoney = (v) => (v == null ? '—' : `<span class="${U.cls(v)}">${v > 0 ? '+' : ''}${money(v)}</span>`);
  const pct = (v, d = 1) => (v == null || !isFinite(v) ? '—' : `<span class="${U.cls(v)}">${U.pct(v, d)}</span>`);
  const dmy = (d) => (d ? d.split('-').reverse().join('/') : '');
  const hzTag = (k) => `<span class="hz-tag" style="--hc:${HZ[k].color}">${HZ[k].abbr}</span>`;
  const UI = {};

  const tab = (app) => (app.paperTab || U.store.get('paperTab', 'manual'));
  const manual = () => Paper.accounts().find((a) => a.type === 'manual');
  const robot = () => Paper.accounts().find((a) => a.type === 'robot');

  // tải giá các mã cần để định giá (chạy nền rồi vẽ lại)
  UI.ensureData = (app) => {
    const syms = [...new Set(Paper.accounts().flatMap((a) => a.fills.map((f) => f.sym).concat(a.lots.map((l) => l.sym))))].filter((s) => !MD.peek(s));
    if (!MD.peek('VNINDEX')) syms.push('VNINDEX');
    if (!syms.length || UI._loading) return;
    UI._loading = true;
    MD.many(syms, (s) => MD.daily(s)).then(() => { if (MD.peek('VNINDEX')) TD.set(MD.peek('VNINDEX')); UI._loading = false; app.renderPaper && app.renderPaper(); }).catch(() => { UI._loading = false; });
  };

  UI.html = (app, compact) => {
    Paper.ensureDefaults(); UI.ensureData(app);
    const t = tab(app);
    const head = `<div class="seg pp-tabs">${[['manual', 'Tự giao dịch', 'wallet'], ['robot', 'Robot', 'bot'], ['compare', 'So sánh', 'compare']].map(([k, l, ic]) => `<button data-pp-tab="${k}" class="${t === k ? 'on' : ''}">${U.icon(ic, 13)} ${l}</button>`).join('')}</div>
      ${DataAPI.demo ? '<div class="note"><b class="ref">Đang dùng dữ liệu mẫu</b>: tài khoản ảo tạm dừng (không khớp lệnh, Robot không chạy) để không ghi kết quả giả.</div>' : ''}`;
    if (t === 'robot') return head + UI.robotHtml(app, robot(), compact);
    if (t === 'compare') return head + UI.compareHtml(app, compact);
    return head + UI.manualHtml(app, manual(), compact);
  };

  function summary(acc, extra = '') {
    const eq = Paper.equity(acc); const st = Paper.stats(acc); const nav = Paper.navSeries(acc);
    const idx = MD.peek('VNINDEX'); let vni = null;
    if (idx && idx.length) { const b0 = idx.filter((b) => MD.iso(b.time) <= acc.startDay).pop(); const b1 = idx[idx.length - 1]; if (b0) vni = (b1.close / b0.close - 1) * 100; }
    const dd = nav.length > 1 ? Paper.maxDD(nav.map((x) => x.v)) : 0;
    const mv = eq - acc.cash;
    return `<div class="pp-sum">
      <div><span>Tổng tài sản</span><b>${money(eq)}</b><small>${pct((eq / acc.initial - 1) * 100, 2)} từ ${dmy(acc.startDay)}</small></div>
      <div><span>Tiền mặt / sức mua</span><b>${money(acc.cash - (acc.type === 'manual' ? Paper.reserved(acc) : 0))}</b><small>${U.num((acc.cash / eq) * 100, 0)}% tài sản</small></div>
      <div><span>Giá trị cổ phiếu</span><b>${money(mv)}</b><small>${st.open} vị thế</small></div>
      <div><span>Lãi/lỗ đã chốt · đang mở</span><b>${sMoney(st.realized)}</b><small>${sMoney(st.unreal)} đang mở</small></div>
      <div><span>VN-Index cùng kỳ</span><b>${vni == null ? '—' : pct(vni, 2)}</b><small>sụt giảm tối đa ${U.pct(dd, 1)}</small></div>
      ${extra}</div>`;
  }

  function posTable(acc, compact, actions) {
    const pos = Paper.positions(acc);
    if (!pos.length) return '<div class="empty">Chưa có vị thế nào.</div>';
    if (compact) return pos.map((p) => `<div class="pp-card" data-open="${p.sym}">
        <div class="pk-c1"><b>${p.sym}</b>${hzTag(p.hz)}<span>${U.num(p.qty, 0)} cp${p.sellable < p.qty ? ` <small class="muted">(KD ${U.num(p.sellable, 0)})</small>` : ''}</span><b class="${U.cls(p.pnl)}">${U.pct(p.pnlPct, 1)}</b></div>
        <div class="pk-c2"><div>Giá vốn<b>${U.price(p.avg)}</b></div><div>Giá<b>${p.price != null ? U.price(p.price) : '…'}</b></div><div>Lãi/lỗ<b class="${U.cls(p.pnl)}">${money(p.pnl)}</b></div></div>
        <div class="pk-c2"><div>Cắt lỗ<b class="down">${p.stop != null ? U.price(p.stop) : '—'}</b></div><div>MT1<b class="up">${p.t1 != null ? U.price(p.t1) : '—'}</b></div><div>Giữ<b>${p.days} phiên</b></div></div>
        ${actions ? `<div class="pk-c3"><button class="btn xs ghost" data-pp-lv="${p.sym}|${p.hz}">Sửa CL/MT</button><button class="btn xs danger" data-pp-sell="${p.sym}|${p.hz}">Bán</button></div>` : ''}</div>`).join('');
    return `<div class="scroll"><table class="tbl pp"><thead><tr><th>Mã</th><th>Kỳ hạn</th><th>KL</th><th>Khả dụng</th><th>Giá vốn</th><th>Giá</th><th>Lãi/lỗ</th><th>%</th><th>Cắt lỗ</th><th>MT1</th><th>MT2</th><th>Giữ</th>${actions ? '<th></th>' : ''}</tr></thead><tbody>
      ${pos.map((p) => `<tr data-open="${p.sym}"><td><b>${p.sym}</b></td><td>${hzTag(p.hz)}</td><td>${U.num(p.qty, 0)}</td><td>${U.num(p.sellable, 0)}</td><td>${U.price(p.avg)}</td>
        <td class="${p.price != null ? U.cls(p.price - p.avg) : ''}">${p.price != null ? U.price(p.price) : '…'}</td><td>${sMoney(p.pnl)}</td><td>${pct(p.pnlPct)}</td>
        <td class="down ${p.stop != null && p.price != null && p.price <= p.stop * 1.015 ? 'blink' : ''}">${p.stop != null ? U.price(p.stop) : '—'}</td><td class="up">${p.t1 != null ? U.price(p.t1) : '—'}</td><td class="up">${p.t2 != null ? U.price(p.t2) : '—'}</td><td>${p.days}</td>
        ${actions ? `<td class="nowrap"><button class="btn xs ghost" data-pp-lv="${p.sym}|${p.hz}">CL/MT</button> <button class="btn xs danger" data-pp-sell="${p.sym}|${p.hz}">Bán</button></td>` : ''}</tr>`).join('')}</tbody></table></div>`;
  }

  function tradesTable(acc, n = 30) {
    const tr = acc.trades.slice().reverse().slice(0, n);
    if (!tr.length) return '<div class="muted small">Chưa có lệnh nào đóng.</div>';
    return `<div class="scroll"><table class="tbl"><thead><tr><th>Bán ngày</th><th>Mã</th><th>Kỳ hạn</th><th>KL</th><th>Mua</th><th>Bán</th><th>Lãi/lỗ</th><th>%</th><th>Phiên</th><th>Lý do</th></tr></thead><tbody>
      ${tr.map((t) => `<tr data-open="${t.sym}"><td>${dmy(t.sellDay)}</td><td><b>${t.sym}</b></td><td>${hzTag(t.hz)}</td><td>${U.num(t.qty, 0)}</td><td>${U.price(t.buyPx)}</td><td>${U.price(t.sellPx)}</td><td>${sMoney(t.pnl)}</td><td>${pct(t.ret)}</td><td>${t.days}</td><td class="small">${U.esc(t.why || '')}</td></tr>`).join('')}</tbody></table></div>`;
  }

  /* ----------------------- tự giao dịch ----------------------- */
  UI.manualHtml = (app, acc, compact) => {
    if (!acc) return '';
    const pend = acc.orders.filter((o) => o.status === 'pending');
    const hist = acc.orders.filter((o) => o.status !== 'pending').slice(0, compact ? 15 : 40);
    const st = (o) => (o.status === 'filled' ? `<span class="up">Khớp ${U.price(o.fillPx)}</span>` : o.status === 'cancelled' ? `<span class="muted">Huỷ — ${U.esc(o.reason || '')}</span>` : U.esc(o.status));
    return `${summary(acc)}
      <div class="dec-btns pp-act"><button class="btn primary" data-pp="order">${U.icon('plus', 14)} Đặt lệnh ảo</button>
        <label class="chk" title="Khi giá chạm mức cắt lỗ của vị thế, tài khoản tự bán phần khả dụng (giống lệnh điều kiện ở công ty chứng khoán)"><input type="checkbox" data-pp-autostop ${acc.autoStop ? 'checked' : ''}> Tự cắt lỗ</label>
        <button class="btn ghost sm" data-pp="reset" data-id="${acc.id}">Đặt lại 1 tỷ</button></div>
      <section class="card"><h4>${U.icon('briefcase', 14)} Danh mục đang đầu tư</h4>${posTable(acc, compact, true)}</section>
      ${pend.length ? `<section class="card"><h4>Lệnh chờ khớp (${pend.length})</h4>${pend.map((o) => `<div class="pp-ord"><span class="${o.side === 'buy' ? 'up' : 'down'}"><b>${o.side === 'buy' ? 'MUA' : 'BÁN'}</b></span> <b>${o.sym}</b> ${hzTag(o.hz)} ${U.num(o.qty, 0)} cp · ${o.type === 'LO' ? 'LO ' + U.price(o.limit) : 'ATO'} · phiên ${dmy(o.forDay)} <button class="btn xs ghost" data-pp-cancel="${o.id}">Huỷ</button></div>`).join('')}</section>` : ''}
      <section class="card"><h4>Lệnh đã đóng (lãi/lỗ thực hiện)</h4>${tradesTable(acc, compact ? 15 : 40)}</section>
      <details class="card"><summary><b>Sổ lệnh</b> (${acc.orders.length})</summary>${hist.map((o) => `<div class="pp-ord small">${dmy(o.day)} · <b class="${o.side === 'buy' ? 'up' : 'down'}">${o.side === 'buy' ? 'MUA' : 'BÁN'}</b> ${o.sym} ${hzTag(o.hz)} ${U.num(o.qty, 0)} · ${o.type === 'LO' ? 'LO ' + U.price(o.limit) : 'thị trường/ATO'} → ${st(o)}${o.src ? ` <span class="muted">· ${U.esc(o.src)}</span>` : ''}</div>`).join('') || '<div class="muted small">Chưa có lệnh.</div>'}</details>
      <div class="note">Mua theo lô 100, phí ${app.state.risk.feePct}% mỗi chiều, thuế bán ${app.state.risk.taxPct}%; cổ phiếu mua phiên D bán được từ phiên D+2. Lệnh thị trường trong giờ khớp ở giá gần nhất; ngoài giờ thành ATO phiên sau. LO hết hiệu lực cuối phiên.</div>`;
  };

  /* ----------------------- robot ----------------------- */
  UI.robotHtml = (app, acc, compact) => {
    if (!acc) return '';
    const S = acc.settings;
    const sleeves = KEYS.map((k) => {
      const st = Paper.stats(acc, k); const eq = Paper.equity(acc, k); const n = Paper.positions(acc, k).length; const pend = (acc.pending || []).filter((o) => o.hz === k).length;
      return `<div class="pp-sleeve" style="--hc:${HZ[k].color}"><div class="mini-h">${HZ[k].label} <small>${S.alloc[k]}%</small></div>
        <b>${money(eq)}</b><div>${pct(st.retPct, 2)} · ${st.n} lệnh đóng${st.win != null ? ` · thắng ${U.num(st.win, 0)}%` : ''}</div><div class="muted small">${n}/${S.maxPos[k]} mã đang giữ${pend ? ` · ${pend} lệnh chờ` : ''}</div></div>`;
    }).join('');
    const pend = acc.pending || [];
    return `${summary(acc, `<div><span>Robot xử lý đến phiên</span><b>${acc.lastDay ? dmy(acc.lastDay) : 'chưa chạy'}</b><small>${acc.checked ? 'kiểm tra ' + new Date(acc.checked + 7 * 3600e3).toISOString().slice(11, 16) : ''}</small></div>`)}
      <div class="pp-sleeves">${sleeves}</div>
      <div class="dec-btns pp-act"><button class="btn primary sm" data-pp="robotrun" ${Paper.busy ? 'disabled' : ''}>${U.icon('refresh', 13)} ${Paper.busy ? 'Robot đang chạy…' : 'Chạy Robot ngay'}</button>
        <button class="btn ghost sm" data-pp="robotcfg">${U.icon('sliders', 13)} Cài đặt Robot</button><button class="btn ghost sm" data-pp="reset" data-id="${acc.id}">Đặt lại Robot</button></div>
      ${pend.length ? `<section class="card"><h4>Lệnh Robot đặt cho phiên tới (${pend.length})</h4>${pend.map((o) => `<div class="pp-ord"><b class="${o.side === 'buy' ? 'up' : 'down'}">${o.side === 'buy' ? 'MUA' : 'BÁN'}</b> <b>${o.sym}</b> ${hzTag(o.hz)} ${o.side === 'buy' ? `giá ≤ ${U.price(o.limit)} · ${U.num(o.weight, 0)}% ngăn · CL ${U.price(o.stop)}` : 'giá mở cửa'} · phiên ${dmy(o.forDay)} <span class="muted small">— ${U.esc(o.why || '')}</span></div>`).join('')}</section>` : ''}
      <section class="card"><h4>${U.icon('bot', 14)} Danh mục Robot đang giữ</h4>${posTable(acc, compact, false)}</section>
      <section class="card"><h4>Lệnh đã đóng</h4>${tradesTable(acc, compact ? 15 : 40)}</section>
      <details class="card" ${compact ? '' : 'open'}><summary><b>Nhật ký Robot</b></summary><div class="pp-log">${acc.log.slice(0, compact ? 40 : 120).map((l) => `<div class="${l.type}"><span class="muted">${dmy(l.day)}</span> ${U.esc(l.msg)}</div>`).join('') || '<div class="muted small">Robot chưa chạy.</div>'}</div></details>
      <div class="note"><b>Cách Robot làm việc:</b> sau mỗi phiên (sau 15:05) Robot chấm rổ ${U.esc(Screener.SCOPES[S.scope] || S.scope)} bằng Hội đồng Agent, chọn mã đạt <i>đủ quy tắc</i> của Danh mục đề xuất cho từng ngăn NH/TH/DH (ngăn T+ dùng đúng quy tắc danh mục đề xuất T+: tín hiệu Robot T+ mới, thanh khoản ≥ 20 tỷ, không mua đuổi, tín hiệu đã kiểm định có lợi thế), đặt lệnh giới hạn cho phiên sau ở cận trên vùng mua (không mua đuổi). Trong phiên Robot khớp lệnh, cắt lỗ khi giá chạm mức cắt lỗ (sau T+2), dời cắt lỗ theo ATR mỗi cuối phiên, bán khi Hội đồng hạ khuyến nghị (T+: tín hiệu bán T+ hoặc giữ quá ${S.tplusMaxHold} phiên). Robot chỉ chạy khi ứng dụng đang mở; mở lại sẽ tự xử lý bù các phiên đã qua bằng giá lịch sử của từng phiên (không nhìn trước).</div>`;
  };

  /* ----------------------- so sánh ----------------------- */
  function navChart(series) {
    // series: [{name, color, pts:[{d, v}]}] — vẽ % thay đổi so với ngày đầu
    const all = series.filter((s) => s.pts.length > 1); if (!all.length) return '<div class="empty small">Cần ít nhất 2 phiên dữ liệu để vẽ đường tài sản.</div>';
    const days = [...new Set(all.flatMap((s) => s.pts.map((p) => p.d)))].sort(); const n = days.length; const W = 640, H = 220, L = 44, R = 10, T = 10, B = 22;
    const vals = all.map((s) => s.pts.map((p) => ({ d: p.d, y: (p.v / s.pts[0].v - 1) * 100 })));
    let lo = Math.min(0, ...vals.flat().map((p) => p.y)), hi = Math.max(0, ...vals.flat().map((p) => p.y)); const pad = (hi - lo) * 0.1 || 1; lo -= pad; hi += pad;
    const x = (d) => L + (days.indexOf(d) / Math.max(1, n - 1)) * (W - L - R); const y = (v) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
    const grid = [lo, 0, hi].map((v) => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="g"/><text x="${L - 4}" y="${y(v) + 3}" text-anchor="end">${U.num(v, 1)}%</text>`).join('');
    return `<svg class="pp-chart" viewBox="0 0 ${W} ${H}">${grid}
      ${vals.map((v, i) => `<polyline fill="none" stroke="${all[i].color}" stroke-width="${all[i].w || 2}" ${all[i].dash ? 'stroke-dasharray="4 3"' : ''} points="${v.map((p) => `${x(p.d).toFixed(1)},${y(p.y).toFixed(1)}`).join(' ')}"/>`).join('')}
      <text x="${L}" y="${H - 6}">${dmy(days[0])}</text><text x="${W - R}" y="${H - 6}" text-anchor="end">${dmy(days[n - 1])}</text></svg>
      <div class="pp-legend">${all.map((s, i) => `<span><i style="background:${s.color}"></i>${U.esc(s.name)} ${pct(vals[i][vals[i].length - 1].y, 2)}</span>`).join('')}</div>`;
  }

  UI.compareHtml = (app, compact) => {
    const m = manual(), r = robot(); if (!m || !r) return '';
    const start = m.startDay > r.startDay ? m.startDay : r.startDay;
    const idx = (MD.peek('VNINDEX') || []).filter((b) => MD.iso(b.time) >= start).map((b) => ({ d: MD.iso(b.time), v: b.close }));
    const nm = Paper.navSeries(m).filter((p) => p.d >= start), nr = Paper.navSeries(r).filter((p) => p.d >= start);
    const chart = navChart([{ name: m.name, color: '#38bdf8', pts: nm }, { name: r.name, color: '#f59e0b', pts: nr }, { name: 'VN-Index', color: '#94a3b8', pts: idx, dash: true, w: 1.4 }]);
    const row = (label, k) => {
      const a = Paper.stats(m, k), b = Paper.stats(r, k);
      const cell = (s, base) => `<td>${sMoney(s.total)}<br><small>${pct(s.retPct, 2)}${base ? ` / ${money(base)}` : ''}</small></td><td>${s.n}${s.open ? `<small> +${s.open} mở</small>` : ''}</td><td>${s.win == null ? '—' : U.num(s.win, 0) + '%'}</td><td>${s.avgRet == null ? '—' : pct(s.avgRet)}</td>`;
      const act = (s) => s.n > 0 || s.open > 0;
      const win = !act(a) || !act(b) || Math.abs(a.total - b.total) < 1 ? '<span class="muted small">chưa so được</span>' : a.total > b.total ? `<span class="pill up">${U.esc(m.name)}</span>` : `<span class="pill" style="color:#f59e0b">Robot</span>`;
      return `<tr><td><b>${label}</b></td>${cell(a)}${cell(b, k ? b.base : null)}<td>${win}</td></tr>`;
    };
    return `<section class="card"><h4>${U.icon('activity', 14)} Tài sản từ ${dmy(start)} (% thay đổi)</h4>${chart}</section>
      <section class="card"><h4>${U.icon('compare', 14)} Hiệu quả theo kỳ hạn</h4>
      <div class="scroll"><table class="tbl cmp"><thead><tr><th rowspan="2">Kỳ hạn</th><th colspan="4">${U.esc(m.name)}</th><th colspan="4">${U.esc(r.name)}</th><th rowspan="2">Hơn</th></tr>
        <tr><th>Lãi/lỗ</th><th>Lệnh đóng</th><th>Thắng</th><th>TB/lệnh</th><th>Lãi/lỗ</th><th>Lệnh đóng</th><th>Thắng</th><th>TB/lệnh</th></tr></thead>
        <tbody>${KEYS.map((k) => row(HZ[k].label, k)).join('')}${row('Tổng tài khoản', null)}</tbody></table></div>
      <div class="note">Lãi/lỗ = đã chốt + đang mở (sau phí, thuế). % của tài khoản tự giao dịch tính trên 1 tỷ (mức đóng góp của từng kỳ hạn); % của Robot tính trên vốn phân bổ của từng ngăn. Muốn so sánh công bằng: bắt đầu hai tài khoản cùng ngày (Đặt lại cả hai), và với tài khoản tự giao dịch hãy gắn đúng kỳ hạn khi đặt lệnh. Cần ít nhất vài chục lệnh đóng ở mỗi kỳ hạn thì tỷ lệ thắng mới có ý nghĩa.</div></section>`;
  };

  /* ----------------------- hộp thoại ----------------------- */
  UI.orderDialog = async (app, pre = {}) => {
    Paper.ensureDefaults();
    const accs = Paper.accounts().filter((a) => a.type === 'manual'); const acc0 = accs[0];
    const st = { sym: (pre.sym || app.state.symbol || '').toUpperCase(), side: pre.side || 'buy', hz: pre.hz || 'medium', type: 'MP' };
    const body = `<div class="form-grid od">
      <label>Tài khoản<select class="input" data-od="acc">${accs.map((a) => `<option value="${a.id}">${U.esc(a.name)}</option>`).join('')}</select></label>
      <label>Mã<input class="input" data-od="sym" value="${U.esc(st.sym)}" autocapitalize="characters"></label>
      <div class="seg od-side"><button data-side="buy" class="${st.side === 'buy' ? 'on buy' : ''}">MUA</button><button data-side="sell" class="${st.side === 'sell' ? 'on sell' : ''}">BÁN</button></div>
      <label>Kỳ hạn<select class="input" data-od="hz">${KEYS.map((k) => `<option value="${k}" ${k === st.hz ? 'selected' : ''}>${HZ[k].label} (${HZ[k].abbr})</option>`).join('')}</select></label>
      <label>Loại lệnh<select class="input" data-od="type"><option value="MP">Thị trường (ngoài giờ: ATO phiên sau)</option><option value="LO">Giới hạn (LO)</option></select></label>
      <label class="od-lim hidden">Giá đặt<input class="input" type="number" step="50" data-od="limit"></label>
      <label>Khối lượng (cp)<input class="input" type="number" step="100" min="0" data-od="qty"></label>
      <div class="od-quick"></div>
      <label>Cắt lỗ<input class="input" type="number" step="50" data-od="stop" value="${pre.plan ? Math.round(pre.plan.stop) : ''}"></label>
      <label>Mục tiêu 1<input class="input" type="number" step="50" data-od="t1" value="${pre.plan ? Math.round(pre.plan.t1) : ''}"></label>
      <label>Mục tiêu 2<input class="input" type="number" step="50" data-od="t2" value="${pre.plan ? Math.round(pre.plan.t2) : ''}"></label>
    </div><div class="od-info note">Đang lấy giá…</div>`;
    const m = U.modal({ title: `${U.icon('wallet', 16)} Đặt lệnh ảo${pre.source ? ` <small class="muted">· ${U.esc(pre.source)}</small>` : ''}`, body, footer: '<button class="btn ghost" data-a="no">Đóng</button><span class="grow"></span><button class="btn primary" data-a="ok">Đặt lệnh</button>' });
    const $ = (k) => U.$(`[data-od="${k}"]`, m.body);
    let ctx = {};
    const info = () => {
      const acc = Paper.get($('acc').value) || acc0; const qty = +$('qty').value || 0; const px = st.type === 'LO' ? +$('limit').value || ctx.price : ctx.price;
      const r = app.state.risk; const val = qty * (px || 0); const f = val * r.feePct / 100, tx = st.side === 'sell' ? val * r.taxPct / 100 : 0;
      const pos = Paper.positions(acc).find((p) => p.sym === st.sym && p.hz === $('hz').value);
      const buyPow = acc.cash - Paper.reserved(acc);
      const trading = U.isTradingTime();
      U.$('.od-info', m.body).innerHTML = ctx.price ? `
        <b>${st.sym}</b> giá ${U.price(ctx.price)} ${ctx.ref ? `(TC ${U.price(ctx.ref)}${ctx.ceil ? ` · trần ${U.price(ctx.ceil)} · sàn ${U.price(ctx.floor)}` : ''})` : ''}<br>
        ${st.side === 'buy' ? `Sức mua: <b>${money(buyPow)}</b>` : `Đang giữ (${HZ[$('hz').value].abbr}): <b>${U.num(pos ? pos.qty : 0, 0)}</b> cp, khả dụng <b>${U.num(pos ? pos.sellable : 0, 0)}</b>`}<br>
        Giá trị ≈ <b>${money(val)}</b> · phí ${money(f)}${tx ? ` · thuế ${money(tx)}` : ''} · ${st.side === 'buy' ? 'tổng trả' : 'thực nhận'} <b>${money(st.side === 'buy' ? val + f : val - f - tx)}</b><br>
        <span class="muted">${trading ? (st.type === 'MP' ? 'Trong giờ: khớp ngay ở giá gần nhất.' : 'LO khớp khi giá chạm giá đặt; hết phiên chưa khớp thì huỷ.') : `Ngoài giờ: lệnh chờ phiên ${dmy(Optimizer.nextSession())}${st.type === 'MP' ? ' (ATO, giá mở cửa)' : ''}.`}</span>` : `Chưa có giá ${st.sym}.`;
      const q = U.$('.od-quick', m.body);
      if (st.side === 'buy') {
        const rec = pre.weight && pre.sym === st.sym ? Math.floor((Paper.equity(acc) * pre.weight / 100) / (px || 1) / 100) * 100 : 0;
        q.innerHTML = `${rec ? `<button data-q="${rec}">Theo đề xuất ${U.num(pre.weight, 1)}% (${U.num(rec, 0)})</button>` : ''}${[10, 20, 50].map((p) => { const v = Math.floor((buyPow * p / 100) / ((px || 1) * (1 + r.feePct / 100)) / 100) * 100; return `<button data-q="${v}">${p}% sức mua</button>`; }).join('')}`;
      } else q.innerHTML = pos ? `<button data-q="${pos.sellable}">Tất cả khả dụng (${U.num(pos.sellable, 0)})</button><button data-q="${Math.floor(pos.sellable / 200) * 100}">Một nửa</button>` : '';
    };
    const load = async () => {
      st.sym = $('sym').value.trim().toUpperCase(); if (!st.sym) return;
      try {
        await MD.daily(st.sym, { minFresh: 3 }); const l = MD.last(st.sym); const inf = await DataAPI.stockInfo(st.sym).catch(() => null);
        const ex = (inf && inf.floor) || 'HOSE';
        const today = l && l.day === TD.today(); const ref = today ? l.ref : l && l.price;
        ctx = l ? { price: l.price, ref, ...MD.band(ref, ex) } : {};
        if (!$('limit').value && l) $('limit').value = Math.round(st.side === 'buy' && pre.plan ? Math.min(pre.plan.buyHigh, l.price) : l.price);
        if (!$('qty').value && st.side === 'buy' && pre.weight) { const acc = Paper.get($('acc').value) || acc0; $('qty').value = Math.floor((Paper.equity(acc) * pre.weight / 100) / l.price / 100) * 100 || 100; }
      } catch (e) { ctx = {}; }
      info();
    };
    m.body.addEventListener('click', (e) => {
      const s = e.target.closest('[data-side]'); if (s) { st.side = s.dataset.side; U.$$('[data-side]', m.body).forEach((b) => { b.classList.toggle('on', b === s); b.classList.toggle('buy', b === s && st.side === 'buy'); b.classList.toggle('sell', b === s && st.side === 'sell'); }); info(); }
      const q = e.target.closest('[data-q]'); if (q) { $('qty').value = q.dataset.q; info(); }
    });
    m.body.addEventListener('change', (e) => { if (e.target === $('type')) { st.type = $('type').value; U.$('.od-lim', m.body).classList.toggle('hidden', st.type !== 'LO'); } if (e.target === $('sym')) load(); info(); });
    m.body.addEventListener('input', U.debounce(() => info(), 150));
    m.foot.onclick = (e) => {
      const a = e.target.closest('[data-a]'); if (!a) return; if (a.dataset.a === 'no') { m.close(); return; }
      const num = (k) => (+$(k).value > 0 ? +$(k).value : null);
      const r = Paper.placeOrder($('acc').value, { sym: st.sym, side: st.side, hz: $('hz').value, qty: +$('qty').value, type: st.type, limit: num('limit'), stop: num('stop'), t1: num('t1'), t2: num('t2'), source: pre.source || 'Tự đặt' }, ctx);
      U.toast(r.msg, r.ok ? 'ok' : 'err', 5000);
      if (r.ok) { Notify.paperEvents(app, Paper.events.splice(0)); m.close(); app.renderPaper && app.renderPaper(); }
    };
    load();
  };

  UI.levelsDialog = (app, sym, hz) => {
    const acc = manual(); const p = Paper.positions(acc).find((x) => x.sym === sym && x.hz === hz); if (!p) return;
    const m = U.modal({ title: `Cắt lỗ / mục tiêu · ${sym} ${HZ[hz].abbr}`, body: `<div class="form-grid">
      <label>Cắt lỗ<input class="input" type="number" step="50" data-lv="stop" value="${p.stop != null ? Math.round(p.stop) : ''}"></label>
      <label>Mục tiêu 1<input class="input" type="number" step="50" data-lv="t1" value="${p.t1 != null ? Math.round(p.t1) : ''}"></label>
      <label>Mục tiêu 2<input class="input" type="number" step="50" data-lv="t2" value="${p.t2 != null ? Math.round(p.t2) : ''}"></label></div>
      <div class="note">Giá vốn ${U.price(p.avg)} · giá hiện tại ${p.price != null ? U.price(p.price) : '—'}. Cảnh báo sẽ báo khi giá chạm các mức này.</div>`, footer: '<span class="grow"></span><button class="btn primary" data-a="ok">Lưu</button>' });
    m.foot.onclick = () => { const v = (k) => { const x = +U.$(`[data-lv="${k}"]`, m.body).value; return x > 0 ? x : null; }; Paper.setLevels(acc.id, sym, hz, { stop: v('stop'), t1: v('t1'), t2: v('t2') }); m.close(); app.renderPaper && app.renderPaper(); };
  };

  UI.robotConfig = (app) => {
    const acc = robot(); const S = acc.settings;
    const m = U.modal({ title: `${U.icon('bot', 16)} Cài đặt Robot`, body: `<div class="form-grid">
      <label>Rổ mã Robot được chọn<select class="input" data-rc="scope">${Object.entries(Screener.SCOPES).map(([v, l]) => `<option value="${v}" ${S.scope === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label>Tỷ trọng tối đa 1 mã (% ngăn)<input class="input" type="number" min="5" max="100" data-rc="maxWeight" value="${S.maxWeight}"></label>
      <label>Giữ T+ tối đa (phiên)<input class="input" type="number" min="3" max="40" data-rc="tplusMaxHold" value="${S.tplusMaxHold}"></label>
      ${KEYS.map((k) => `<label>${HZ[k].label}: % vốn · số mã tối đa<span class="m-row2"><input class="input" type="number" min="0" max="100" data-rc-a="${k}" value="${S.alloc[k]}"><input class="input" type="number" min="0" max="15" data-rc-n="${k}" value="${S.maxPos[k]}"></span></label>`).join('')}
    </div><div class="note">Đổi tỷ lệ phân bổ chỉ áp dụng khi <b>Đặt lại Robot</b> (tiền đã chia vào các ngăn). Rổ mã, số mã, tỷ trọng áp dụng từ lần chạy tới.</div>`, footer: '<span class="grow"></span><button class="btn primary" data-a="ok">Lưu</button>' });
    m.foot.onclick = () => {
      const a = Paper.get(acc.id); const v = (sel) => +U.$(sel, m.body).value;
      a.settings.scope = U.$('[data-rc="scope"]', m.body).value; a.settings.maxWeight = v('[data-rc="maxWeight"]'); a.settings.tplusMaxHold = v('[data-rc="tplusMaxHold"]');
      const al = {}; KEYS.forEach((k) => { al[k] = v(`[data-rc-a="${k}"]`); a.settings.maxPos[k] = v(`[data-rc-n="${k}"]`); });
      const sum = Object.values(al).reduce((x, y) => x + y, 0); if (Math.abs(sum - 100) > 0.5) { U.toast(`Tổng phân bổ phải là 100% (đang ${sum}%)`, 'err'); return; }
      a.settings.pendingAlloc = al; Paper.put(a); m.close(); U.toast('Đã lưu cài đặt Robot', 'ok'); app.renderPaper && app.renderPaper();
    };
  };

  UI.resetDialog = async (app, id) => {
    const acc = Paper.get(id); if (!acc) return;
    const isR = acc.type === 'robot';
    const m = U.modal({ title: `Đặt lại: ${U.esc(acc.name)}`, body: `<div class="form-grid">
      <label>Vốn ban đầu (triệu đồng)<input class="input" type="number" min="10" step="10" data-rs="cap" value="${acc.initial / 1e6}"></label>
      ${isR ? `<label>Bắt đầu<select class="input" data-rs="start"><option value="0">Từ phiên tới (khuyên dùng để so sánh)</option><option value="21">Chạy thử lùi 1 tháng</option><option value="63">Chạy thử lùi 3 tháng</option><option value="126">Chạy thử lùi 6 tháng</option></select></label>` : ''}
    </div><div class="note">Xoá toàn bộ lệnh, vị thế và lịch sử của tài khoản này. ${isR ? 'Chạy thử lùi: Robot đi lại từng phiên quá khứ chỉ với dữ liệu có đến phiên đó — để xem cách Robot hoạt động, không so sánh được với tài khoản tự giao dịch bắt đầu hôm nay.' : ''}</div>`, footer: '<button class="btn ghost" data-a="no">Huỷ</button><span class="grow"></span><button class="btn danger" data-a="ok">Đặt lại</button>' });
    m.foot.onclick = async (e) => {
      const a = e.target.closest('[data-a]'); if (!a) return; if (a.dataset.a === 'no') { m.close(); return; }
      const cap = Math.max(10, +U.$('[data-rs="cap"]', m.body).value || 1000) * 1e6; const back = isR ? +U.$('[data-rs="start"]', m.body).value : 0;
      let startDay = null; if (back) { const D = TD.days; const lc = TD.lastClosed(); const i = D.indexOf(lc); startDay = D[Math.max(0, i - back)]; }
      const old = Paper.get(id); const n = Paper.reset(id, { initial: cap, startDay });
      if (isR && old.settings) { const a2 = Paper.get(n.id); a2.settings = { ...old.settings, alloc: old.settings.pendingAlloc || old.settings.alloc }; delete a2.settings.pendingAlloc; KEYS.forEach((k) => { a2.sleeveCash[k] = cap * a2.settings.alloc[k] / 100; }); Paper.put(a2); }
      m.close(); U.toast('Đã đặt lại tài khoản', 'ok');
      if (isR) UI.runRobot(app, true); else app.renderPaper && app.renderPaper();
    };
  };

  UI.runRobot = async (app, force) => {
    if (DataAPI.demo) { U.toast('Đang dùng dữ liệu mẫu — Robot không chạy', 'warn'); return; }
    const acc = robot(); if (!acc) return;
    app.robotProg = 'Robot đang chạy…'; app.renderPaper && app.renderPaper();
    try { await Paper.robotRun(Paper.get(acc.id), app, { onProgress: (l, k, n) => { const el = U.$('[data-pp="robotrun"]'); if (el) el.textContent = `${l} ${k}/${n}`; } }); }
    catch (e) { console.error(e); U.toast('Robot lỗi: ' + e.message, 'err'); }
    Notify.paperEvents(app, Paper.events.splice(0));
    app.robotProg = null; app.renderPaper && app.renderPaper();
  };

  UI.onClick = (app, e) => {
    const t = e.target.closest('[data-pp-tab]'); if (t) { app.paperTab = t.dataset.ppTab; U.store.set('paperTab', app.paperTab); app.renderPaper && app.renderPaper(); return true; }
    const b = e.target.closest('[data-pp]');
    if (b) {
      const a = b.dataset.pp;
      if (a === 'order') UI.orderDialog(app, {});
      if (a === 'reset') UI.resetDialog(app, b.dataset.id);
      if (a === 'robotrun') UI.runRobot(app, true);
      if (a === 'robotcfg') UI.robotConfig(app);
      return true;
    }
    const s = e.target.closest('[data-pp-sell]'); if (s) { e.stopPropagation(); const [sym, hz] = s.dataset.ppSell.split('|'); UI.orderDialog(app, { sym, hz, side: 'sell', source: 'Bán vị thế' }); return true; }
    const l = e.target.closest('[data-pp-lv]'); if (l) { e.stopPropagation(); const [sym, hz] = l.dataset.ppLv.split('|'); UI.levelsDialog(app, sym, hz); return true; }
    const c = e.target.closest('[data-pp-cancel]'); if (c) { Paper.cancelOrder(manual().id, c.dataset.ppCancel); app.renderPaper && app.renderPaper(); return true; }
    return false;
  };
  UI.onChange = (app, e) => {
    if (e.target.matches('[data-pp-autostop]')) { const a = manual(); a.autoStop = e.target.checked; Paper.put(a); U.toast(a.autoStop ? 'Đã bật tự cắt lỗ cho tài khoản tự giao dịch' : 'Đã tắt tự cắt lỗ', 'ok'); return true; }
    return false;
  };

  window.PaperUI = UI;
})();
