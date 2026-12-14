/* =====================================================================
 * GIAO DIỆN QUYẾT ĐỊNH: dải tóm tắt trên biểu đồ, bảng quyết định (thanh bên),
 * tab "Hội đồng Agent" (phần phân tích), cài đặt vốn/rủi ro và cảnh báo.
 * Dữ liệu lấy từ Agents.decide() (js/agents.js).
 * ===================================================================== */
(function () {
  const HZ = () => Agents.HORIZONS;
  const money = (v) => (v == null || !isFinite(v) ? '—' : Math.abs(v) >= 1e9 ? U.num(v / 1e9, 2) + ' tỷ' : U.num(v / 1e6, 1) + ' triệu');
  const mkt = (s) => (s == null ? ['không rõ', 'muted'] : s >= 30 ? ['TĂNG', 'up'] : s >= 0 ? ['TÍCH CỰC', 'up'] : s >= -30 ? ['THẬN TRỌNG', 'ref'] : ['GIẢM', 'down']);
  const gauge = (v, color) => `<div class="gauge"><i style="left:${Math.max(0, Math.min(100, v))}%;background:${color || 'var(--ink)'}"></i></div>`;
  const bar = (s) => { const w = Math.min(50, Math.abs(s || 0) / 2); return `<span class="sbar"><i class="${s >= 0 ? 'pos' : 'neg'}" style="width:${w}%;${s >= 0 ? 'left:50%' : `right:50%`}"></i></span>`; };

  const UI = {};

  /* ---------------- Dải tóm tắt phía trên biểu đồ ---------------- */
  UI.strip = (app) => {
    const el = U.$('#decStrip'); if (!el) return;
    const d = app.decision; const st = app.state;
    if (!d) { el.innerHTML = `<span class="ds-title">${U.icon('grid', 13)} Hội đồng ${Agents.list.length} agent</span><span class="muted">${app.decisionLocked ? '<b class="ref">Đã khoá khuyến nghị</b> — đang dùng dữ liệu mẫu, không phải giá thật' : app.decisionBusy ? 'đang phân tích…' : 'chưa đủ dữ liệu nến ngày (cần ≥ 60 phiên)'}</span>`; return; }
    const m = mkt(d.market.score);
    const cur = d.horizons[st.plan] || d.horizons[d.best];
    el.innerHTML = `
      <span class="ds-title" title="Hội đồng ${Agents.list.length} agent: mỗi agent phân tích theo một trường phái khác nhau rồi biểu quyết theo từng kỳ hạn">${U.icon('grid', 13)} Hội đồng</span>
      ${Object.values(d.horizons).map((h) => `<button class="ds-hz ${st.plan === h.key ? 'on' : ''}" data-hz="${h.key}" style="--hc:${h.color}" title="${h.label} (${h.range}): ${h.agree}/${h.voters} agent đồng thuận. Bấm để vẽ kế hoạch lên biểu đồ">
        <b>${h.abbr}</b><span class="pill ${h.cls}">${h.action}</span><small>${h.score100}</small></button>`).join('')}
      ${d.tentative ? '<span class="tag ref" title="Phiên chưa đóng cửa: tín hiệu tính trên nến ngày đang chạy, có thể đổi đến 14:45">⏳ tạm tính</span>' : ''}
      ${d.tuned ? `<span class="tag on" title="Đang dùng thông số đã rà soát & tối ưu ngày ${U.esc(d.tuned.date)}">⚙ tối ưu</span>` : ''}
      ${d.gate && d.gate.anyPass ? `<span class="tag up" title="Đạt cổng xác suất cao: Hội đồng đồng thuận cao + mẫu hình đã kiểm định có lợi thế">★ ${Object.entries(d.gate.horizons).filter(([, x]) => x.pass).map(([k]) => Agents.HORIZONS[k].abbr).join('/')} xác suất cao</span>` : ''}
      ${d.gate && d.gate.distWarn && d.gate.distWarn.length ? `<span class="tag down" title="${U.esc(d.gate.distWarn.map((a) => a.s.name).join(', '))}">⚠ ${d.gate.distWarn.map((a) => a.s.abbr).join(' ')}</span>` : ''}
      <span class="ds-sep"></span>
      <span class="ds-kv" title="Agent Thị trường chung: xu hướng VN-Index và ngày phân phối">Thị trường <b class="${m[1]}">${m[0]}</b></span>
      ${cur && cur.size ? `<span class="ds-kv" title="Tỷ trọng gợi ý theo rủi ro cho kỳ hạn ${cur.label}">Tỷ trọng ${cur.abbr} <b class="${cur.size.weight > 0 ? 'up' : 'muted'}">${U.num(cur.size.weight, 1)}%</b>${cur.size.shares ? ` ≈ ${U.num(cur.size.shares)} cp` : ''}</span>` : ''}
      <span class="grow"></span>
      <label class="check small" title="Hiện các điểm MUA/BÁN/CẮT LỖ trong quá khứ của tín hiệu đồng thuận (khung D)"><input type="checkbox" data-ds="marks" ${st.consMarks ? 'checked' : ''}> Điểm M/B</label>
      <button class="tb-btn sm" data-ds="toggle" title="Bật/tắt hộp kế hoạch trên biểu đồ">${st.plan === 'none' ? 'Hiện KH' : 'Ẩn KH'}</button>
      <button class="tb-btn sm" data-ds="settings" title="Vốn, % rủi ro mỗi lệnh, phí, thuế, cảnh báo">${U.icon('sliders', 12)} Vốn</button>`;
  };

  /* ---------------- Bảng quyết định (thanh bên phải) ---------------- */
  UI.panel = (app) => {
    const d = app.decision; const st = app.state;
    if (!d) return app.decisionLocked ? `<div class="empty"><b class="ref">Đã khoá khuyến nghị</b><br>Ứng dụng đang dùng DỮ LIỆU MẪU (không kết nối được nguồn giá) nên Hội đồng Agent không đưa ra điểm mua/bán, kế hoạch hay tỷ trọng. Kiểm tra mạng hoặc chạy <code>python3 server.py</code>.</div>` : `<div class="empty">${app.decisionBusy ? 'Hội đồng agent đang phân tích…' : 'Chưa đủ dữ liệu nến ngày để phân tích (cần ít nhất 60 phiên).'}</div>`;
    const hk = app.sideHz || (st.plan !== 'none' ? st.plan : d.best) || 'medium';
    const h = d.horizons[hk] || Object.values(d.horizons)[0];
    const p = h.plan, z = h.size, bt = h.bt; const sym = app.state.symbol;
    const P = (v) => U.price(v, sym);
    const ids = Object.keys(h.weights);
    const ags = d.agents.filter((a) => ids.includes(a.id)).sort((a, b) => (h.weights[b.id] || 0) - (h.weights[a.id] || 0));
    const m = mkt(d.market.score);
    return `
      <div class="dec-tabs">${Object.values(d.horizons).map((x) => `<button data-dec-hz="${x.key}" class="${x.key === h.key ? 'on' : ''}" style="--hc:${x.color}">${x.abbr} <span class="pill ${x.cls}">${x.score100}</span></button>`).join('')}</div>
      <div class="dec-card ${h.cls}" style="--hc:${h.color}">
        <div class="dec-h">${h.label} <small>${h.range}</small>${d.best === h.key ? ' <span class="tag on">phù hợp nhất</span>' : ''}${h.isTuned ? ' <span class="tag on" title="Thông số kỳ hạn này đã được tối ưu">⚙ tối ưu</span>' : ''}</div>
        <div class="dec-act ${h.cls}">${h.action}</div>
        ${gauge(h.score100, h.color)}
        <div class="dec-sub"><span>Điểm đồng thuận <b>${h.score100}/100</b></span><span><b>${h.agree}/${h.voters}</b> agent đồng ý</span></div>
        <div class="dec-sub"><span>Thị trường chung: <b class="${m[1]}">${m[0]}</b></span><span>Giá: <b>${P(d.price)}</b></span></div>
        ${h.why ? `<div class="note">⚠ ${U.esc(h.why)}</div>` : ''}
        ${h.fitBad ? `<div class="note">⚠ <b>Mã này lịch sử kém với hệ thống</b> ở kỳ hạn ${h.label} (${h.fit.n} lệnh, kỳ vọng ${U.pct(h.fit.exp, 1)}/lệnh) → tỷ trọng gợi ý đã giảm 50%.</div>` : ''}
        ${d.tentative ? '<div class="note">⏳ <b>Tạm tính trong phiên</b>: nến ngày chưa đóng, kết quả có thể đổi đến khi đóng cửa (14:45). Tín hiệu xác nhận dựa trên giá đóng cửa.</div>' : ''}
      </div>
      ${d.gate && window.SetupsUI ? `<div class="sub-card"><div class="mini-h">Khuyến nghị cuối · tín hiệu sớm & xác suất</div>${SetupsUI.panel(app, d.gate, h.key)}</div>` : ''}
      <div class="sub-card">
        <div class="mini-h">Kế hoạch giao dịch</div>
        <div class="kv"><span>Vùng mua</span><b class="accent">${P(p.buyLow)} – ${P(p.buyHigh)}</b></div>
        <div class="kv"><span>Cắt lỗ</span><b class="down">${P(p.stop)} <small>${U.pct(p.stopPct, 1)}</small></b></div>
        <div class="kv"><span>Mục tiêu 1</span><b class="up">${P(p.t1)} <small>${U.pct(p.t1Pct, 1)}</small></b></div>
        <div class="kv"><span>Mục tiêu 2</span><b class="up">${P(p.t2)} <small>${U.pct(p.t2Pct, 1)}</small></b></div>
        <div class="kv"><span>Lãi/lỗ kỳ vọng (R:R)</span><b class="${p.rr >= 2 ? 'up' : p.rr >= 1.3 ? 'ref' : 'down'}">1:${U.num(p.rr, 1)} / 1:${U.num(p.rr2, 1)}</b></div>
        <div class="note">${U.esc(p.note)}</div>
      </div>
      <div class="sub-card">
        <div class="mini-h">Tỷ trọng gợi ý · vốn ${money(d.risk.capital)}</div>
        ${z && z.shares ? `
          <div class="dec-size"><b>${U.num(z.weight, 1)}%</b><span>${U.num(z.shares)} cp<br>≈ ${money(z.value)}</span></div>
          <div class="kv"><span>Rủi ro tối đa nếu cắt lỗ</span><b class="down">${money(z.riskVND)}</b></div>
          <div class="note">= vốn × ${U.num(d.risk.riskPct, 1)}% ÷ (giá vào − cắt lỗ), tối đa ${d.risk.maxWeight}%/mã, × ${z.aF} theo mức đồng thuận × ${z.mF} theo thị trường.</div>
          <div class="tranche">${z.tranches.map((t) => `<div><b>${t.label}:</b> ${U.num(t.shares)} cp <span class="muted">${U.esc(t.cond)}</span></div>`).join('')}</div>`
        : z && z.aF > 0 && z.oddShares > 0 ? `<div class="note"><b class="ref">Chưa đủ 1 lô 100 cp:</b> với vốn ${money(d.risk.capital)} và rủi ro ${U.num(d.risk.riskPct, 1)}%/lệnh, khoảng cắt lỗ ${U.pct(p.stopPct, 1)} chỉ cho phép khoảng <b>${U.num(z.oddShares)} cp</b> (≈ ${money(z.oddShares * p.entry)}). Có thể mua lô lẻ, tăng % rủi ro hoặc chọn kỳ hạn có cắt lỗ gần hơn.</div>`
        : `<div class="note"><b class="ref">Chưa nên mua</b> ở kỳ hạn này (${h.action}). ${h.score < -10 ? 'Nếu đang nắm giữ: cân nhắc hạ tỷ trọng, giữ kỷ luật cắt lỗ.' : 'Theo dõi đến khi điểm đồng thuận vượt 60/100.'}</div>`}
      </div>
      ${bt ? `<div class="sub-card">
        <div class="mini-h">Kiểm định tín hiệu ${h.abbr} trên mã này (${U.num(bt.years, 1)} năm, sau phí, thuế, T+2)</div>
        <div class="trio stat"><div>Số lệnh<b>${bt.count}</b></div><div>Xác suất thắng<b class="${bt.winRate >= 50 ? 'up' : 'down'}">${bt.winRate == null ? '—' : U.num(bt.winRate, 0) + '%'}</b>${bt.n ? `<small>${U.num(bt.winLo, 0)}–${U.num(bt.winHi, 0)}%</small>` : ''}</div><div>Kỳ vọng/lệnh<b class="${U.cls(bt.avg)}">${U.pct(bt.avg, 1)}</b></div></div>
        ${bt.n ? `<div class="kv"><span>TB lệnh thắng / thua</span><b><span class="up">${U.pct(bt.avgWin, 1)}</span> / <span class="down">${U.pct(bt.avgLoss, 1)}</span></b></div>
        <div class="kv"><span>Chạm MT1 trước cắt lỗ</span><b>${U.num(bt.pT1, 0)}%</b></div>` : ''}
        <div class="kv"><span>Tổng LN kép / mua và giữ</span><b><span class="${U.cls(bt.total)}">${U.pct(bt.total, 0)}</span> / <span class="${U.cls(bt.buyHold)}">${U.pct(bt.buyHold, 0)}</span></b></div>
        <div class="kv"><span>Sụt giảm lớn nhất · hệ số lãi</span><b><span class="down">${U.pct(bt.mdd, 1)}</span> · ${bt.pf == null ? '—' : U.num(bt.pf, 2)}</b></div>
        ${bt.open ? `<div class="kv"><span>Lệnh đang mở</span><b class="${U.cls(bt.open.ret)}">${U.pct(bt.open.ret, 1)}</b></div>` : ''}
        ${bt.count < 8 ? '<div class="note">Ít lệnh — kết quả chưa đủ tin cậy về thống kê.</div>' : ''}
      </div>` : ''}
      <div class="mini-h" style="margin-top:4px">Phiếu bầu của các agent (${h.abbr})</div>
      <div class="votes">${ags.map((a) => `
        <details class="vote"><summary><span class="v-ic">${a.icon}</span><span class="v-n">${U.esc(a.name)}<small>${Math.round((h.weights[a.id] || 0) * 100)}%</small></span>${bar(a.score)}<span class="pill ${a.vote.cls}">${a.vote.label}</span></summary>
          <div class="v-body"><div class="muted">${U.esc(a.school)}</div><ul>${a.reasons.map((r) => `<li>${U.esc(r)}</li>`).join('')}</ul></div></details>`).join('')}</div>
      <div class="dec-btns">
        <button class="btn sm ${st.plan === h.key ? 'ghost' : 'primary'}" data-act="dec-draw" data-hz="${h.key}">${st.plan === h.key ? 'Đang vẽ trên biểu đồ' : 'Vẽ kế hoạch lên biểu đồ'}</button>
        ${h.cls === 'up' && !app.decisionLocked ? `<button class="btn sm buy" data-act="dec-paper" data-hz="${h.key}" title="Đặt lệnh mua trong tài khoản ảo theo kế hoạch này">Mua ảo</button>` : ''}
        <button class="btn sm ghost" data-act="dec-council">Chi tiết</button>
        <button class="icon-btn" data-act="dec-settings" title="Vốn & rủi ro">${U.icon('sliders', 15)}</button>
      </div>
      ${UI.alertLog(app)}
      <div class="note">Tín hiệu tự động từ dữ liệu quá khứ, không phải khuyến nghị đầu tư. Luôn đặt lệnh cắt lỗ.</div>`;
  };

  UI.alertLog = (app) => {
    const log = UI.Alerts.log; if (!log.length) return '';
    return `<div class="sub-card"><div class="mini-h">Cảnh báo gần đây</div>${log.slice(0, 8).map((x) => `<div class="alog ${x.type}"><span>${x.time}</span> ${U.esc(x.msg)}</div>`).join('')}</div>`;
  };

  /* ---------------- Tab "Hội đồng Agent" trong phần Phân tích mã ---------------- */
  UI.council = (app) => {
    const d = app.decision; const sym = app.state.symbol;
    if (!d) return app.decisionLocked ? `<div class="empty"><b class="ref">Đã khoá khuyến nghị</b><br>Ứng dụng đang dùng DỮ LIỆU MẪU (không kết nối được nguồn giá) nên Hội đồng Agent không đưa ra điểm mua/bán, kế hoạch hay tỷ trọng. Kiểm tra mạng hoặc chạy <code>python3 server.py</code>.</div>` : `<div class="empty">${app.decisionBusy ? 'Hội đồng agent đang phân tích…' : 'Chưa đủ dữ liệu nến ngày để phân tích.'}</div>`;
    const P = (v) => U.price(v, sym); const H = Object.values(d.horizons);
    const daily = (app.extra && app.extra.daily) || [];
    const evRows = H.flatMap((h) => (h.bt ? h.bt.events.slice(-6).map((e) => ({ ...e, h })) : [])).sort((a, b) => b.i - a.i).slice(0, 15);
    return `
      <div class="an-grid">${H.map((h) => `
        <section class="card hz-card" style="--hc:${h.color}">
          <h4 style="color:${h.color}">${h.label} <small class="muted">${h.range}</small>${d.best === h.key ? ' <span class="tag on">phù hợp nhất</span>' : ''}</h4>
          <div class="dec-act ${h.cls}">${h.action} <small>${h.score100}/100 · ${h.agree}/${h.voters} đồng ý</small></div>
          ${gauge(h.score100, h.color)}
          <div class="kv"><span>Vùng mua</span><b>${P(h.plan.buyLow)} – ${P(h.plan.buyHigh)}</b></div>
          <div class="kv"><span>Cắt lỗ</span><b class="down">${P(h.plan.stop)} <small>${U.pct(h.plan.stopPct, 1)}</small></b></div>
          <div class="kv"><span>MT1 / MT2</span><b class="up">${P(h.plan.t1)} / ${P(h.plan.t2)}</b></div>
          <div class="kv"><span>R:R</span><b>1 : ${U.num(h.plan.rr, 1)}</b></div>
          <div class="kv"><span>Tỷ trọng gợi ý</span><b class="${h.size && h.size.weight ? 'up' : 'muted'}">${h.size ? U.num(h.size.weight, 1) + '% · ' + U.num(h.size.shares) + ' cp' : '—'}</b></div>
          ${h.bt ? `<div class="kv"><span>Kiểm định ${U.num(h.bt.years, 0)} năm</span><b>${h.bt.count} lệnh · thắng ${h.bt.winRate == null ? '—' : U.num(h.bt.winRate, 0) + '%'} · TB ${U.pct(h.bt.avg, 1)}</b></div>` : ''}
          <button class="btn sm ${app.state.plan === h.key ? 'ghost' : 'primary'}" data-act="council-draw" data-hz="${h.key}">${app.state.plan === h.key ? 'Đang vẽ trên biểu đồ' : 'Vẽ kế hoạch lên biểu đồ'}</button>
        </section>`).join('')}</div>
      <section class="card">
        <h4>${U.icon('grid', 14)} Biểu quyết của ${d.agents.length} agent</h4>
        <div class="scroll"><table class="tbl council"><thead><tr><th>Agent</th><th>Trường phái</th><th>Điểm</th><th>Phiếu</th>${H.map((h) => `<th title="Trọng số trong kỳ hạn ${h.label}">${h.abbr}</th>`).join('')}<th>Lý do chính</th></tr></thead><tbody>
        ${d.agents.map((a) => `<tr><td><b>${a.icon} ${U.esc(a.name)}</b></td><td class="muted">${U.esc(a.school)}</td><td class="${a.score == null ? 'muted' : U.cls(a.score)}">${a.score == null ? '—' : U.signed(a.score)}</td><td><span class="pill ${a.vote.cls}">${a.vote.label}</span></td>
          ${H.map((h) => `<td class="muted">${h.weights[a.id] ? Math.round(h.weights[a.id] * 100) + '%' : ''}</td>`).join('')}<td class="wrap">${U.esc(a.reasons.slice(0, 3).join(' · '))}</td></tr>`).join('')}
        </tbody></table></div>
        <div class="note">Điểm mỗi agent từ −100 (bán mạnh) đến +100 (mua mạnh). Điểm đồng thuận = trung bình có trọng số; agent thiếu dữ liệu được bỏ qua. Trọng số và ngưỡng chỉnh trong <code>js/agents.js</code>.</div>
      </section>
      <section class="card">
        <h4>${U.icon('zap', 14)} Tín hiệu đồng thuận gần nhất (nến ngày)</h4>
        <table class="tbl"><thead><tr><th>Ngày</th><th>Kỳ hạn</th><th>Tín hiệu</th><th>Giá</th><th>Đến nay</th></tr></thead><tbody>
        ${evRows.map((e) => { const b = daily[e.i]; if (!b) return ''; const last = daily[daily.length - 1].close; return `<tr><td>${U.date(b.time)}</td><td style="color:${e.h.color}">${e.h.label}</td><td class="${e.type === 'buy' ? 'up' : 'down'}">${U.esc(e.label)}</td><td>${P(b.close)}</td><td class="${U.cls(last - b.close)}">${U.pct((last / b.close - 1) * 100, 1)}</td></tr>`; }).join('') || '<tr><td colspan="5">Chưa có tín hiệu</td></tr>'}
        </tbody></table>
        <div class="note">Quy tắc kiểm định: tín hiệu tính ở giá đóng cửa, lệnh khớp ở giá mở cửa phiên sau. MUA khi điểm đồng thuận vượt ngưỡng vào (NH ${HZ().short.entry}, TH ${HZ().medium.entry}, DH ${HZ().long.entry}); BÁN khi xuống dưới ngưỡng ra hoặc chạm cắt lỗ động theo ATR; nắm giữ tối thiểu ${d.risk.minHold} phiên (T+2); trừ phí ${d.risk.feePct}%/chiều và thuế bán ${d.risk.taxPct}%.</div>
      </section>`;
  };

  /* ---------------- Cài đặt vốn, rủi ro, cảnh báo ---------------- */
  UI.settings = (app) => {
    const r = { ...Agents.DEFAULT_RISK, ...(app.state.risk || {}) }; const al = app.state.alerts || {};
    const f = (k, label, val, step, hint) => `<label>${label}<input class="input" type="number" step="${step}" data-k="${k}" value="${val}"><small class="muted">${hint}</small></label>`;
    const body = `
      <p class="muted">Tỷ trọng gợi ý tính theo rủi ro: mỗi lệnh chỉ chấp nhận mất tối đa một phần nhỏ của vốn nếu chạm cắt lỗ.</p>
      <div class="form-grid">
        ${f('capital', 'Tổng vốn (triệu đồng)', r.capital / 1e6, 10, 'Dùng để quy ra số cổ phiếu')}
        ${f('riskPct', 'Rủi ro mỗi lệnh (% vốn)', r.riskPct, 0.25, 'Thường 0,5–2%')}
        ${f('maxWeight', 'Tỷ trọng tối đa mỗi mã (%)', r.maxWeight, 1, 'Đa dạng hoá, thường 10–25%')}
        ${f('feePct', 'Phí giao dịch mỗi chiều (%)', r.feePct, 0.01, 'Theo công ty chứng khoán')}
        ${f('taxPct', 'Thuế khi bán (%)', r.taxPct, 0.01, 'Hiện là 0,1% giá bán')}
        ${f('minHold', 'Nắm giữ tối thiểu (phiên)', r.minHold, 1, 'T+2: cổ phiếu về sau 2 phiên')}
        ${f('maxPositions', 'Số mã nắm giữ tối đa', r.maxPositions, 1, 'Bộ lọc chỉ phân bổ cho N mã điểm cao nhất')}
      </div>
      <h5 class="sec-h">Cảnh báo thời gian thực</h5>
      <label class="check"><input type="checkbox" data-a="on" ${al.on !== false ? 'checked' : ''}> Báo khi hành động của hội đồng thay đổi, giá vào vùng mua, chạm cắt lỗ hoặc mục tiêu</label>
      <label class="check"><input type="checkbox" data-a="sound" ${al.sound !== false ? 'checked' : ''}> Phát âm thanh</label>
      <label class="check"><input type="checkbox" data-a="notify" ${al.notify ? 'checked' : ''}> Thông báo của hệ thống (cả khi đang ở cửa sổ khác)</label>
      <label class="check"><input type="checkbox" data-a="watch" ${al.watch !== false ? 'checked' : ''}> Theo dõi cả danh mục (quét lại mỗi phút trong giờ giao dịch)</label>`;
    const m = U.modal({ title: `${U.icon('sliders', 16)} Vốn, rủi ro & cảnh báo`, body, footer: '<button class="btn ghost" data-a="def">Mặc định</button><span class="grow"></span><button class="btn ghost" data-a="no">Huỷ</button><button class="btn primary" data-a="ok">Lưu</button>' });
    m.foot.onclick = async (e) => {
      const a = e.target.closest('[data-a]'); if (!a) return;
      if (a.dataset.a === 'def') { const D = Agents.DEFAULT_RISK; U.$$('[data-k]', m.body).forEach((i) => { i.value = i.dataset.k === 'capital' ? D.capital / 1e6 : D[i.dataset.k]; }); return; }
      if (a.dataset.a === 'ok') {
        const nr = {}; U.$$('[data-k]', m.body).forEach((i) => { nr[i.dataset.k] = +i.value; }); nr.capital *= 1e6;
        app.state.risk = nr;
        const na = {}; U.$$('[data-a]', m.body).forEach((i) => { if (i.type === 'checkbox') na[i.dataset.a] = i.checked; });
        if (na.notify && 'Notification' in window && Notification.permission !== 'granted') { try { await Notification.requestPermission(); } catch (er) { /* */ } }
        app.state.alerts = na; app.saveState(); app.recomputeDecision();
      }
      m.close();
    };
  };

  /* ---------------- Cảnh báo thời gian thực ---------------- */
  UI.Alerts = {
    last: {}, lastPrice: {}, fired: new Set(), log: [],
    check(app, sym, d, isCurrent) {
      if (!d) return;
      // tách trạng thái của mã đang xem (đủ dữ liệu) và mã trong danh mục (chế độ nhanh) để không báo nhầm
      const key = sym + (isCurrent ? '|full' : '|watch');
      const cur = Object.fromEntries(Object.entries(d.horizons).map(([k, h]) => [k, h.action]));
      const prev = this.last[key]; this.last[key] = cur;
      const pp = this.lastPrice[key]; this.lastPrice[key] = d.price;
      const al = app.state.alerts || {}; if (al.on === false || !prev) return;
      for (const [k, h] of Object.entries(d.horizons)) {
        if (prev[k] && prev[k] !== h.action) this.fire(app, `${sym} · ${h.label}: ${prev[k]} → ${h.action} (${h.score100}/100)`, h.cls === 'up' ? 'ok' : h.cls === 'down' ? 'err' : 'warn');
      }
      const h = d.horizons[app.state.plan]; if (!isCurrent || !h || pp == null) return;
      const p = h.plan, x = d.price, P = (v) => U.price(v, sym);
      if (pp > p.stop && x <= p.stop) this.fire(app, `${sym} chạm CẮT LỖ ${h.abbr} ${P(p.stop)}`, 'err');
      if (pp < p.t1 && x >= p.t1) this.fire(app, `${sym} đạt MỤC TIÊU 1 ${h.abbr} ${P(p.t1)}`, 'ok');
      if (pp < p.t2 && x >= p.t2) this.fire(app, `${sym} đạt MỤC TIÊU 2 ${h.abbr} ${P(p.t2)}`, 'ok');
      if ((pp > p.buyHigh || pp < p.buyLow) && x >= p.buyLow && x <= p.buyHigh && h.score >= 20) this.fire(app, `${sym} vào VÙNG MUA ${h.abbr} ${P(p.buyLow)}–${P(p.buyHigh)}`, 'info');
    },
    fire(app, msg, type) {
      const key = U.todayISO() + msg; if (this.fired.has(key)) return; this.fired.add(key);
      this.log.unshift({ msg, type, time: U.hhmm(Date.now() / 1000 + 7 * 3600) }); this.log = this.log.slice(0, 30);
      // chuyển cho bộ cảnh báo chung (lưu nhật ký, âm thanh, thông báo hệ thống, đẩy về điện thoại)
      if (window.Notify) { Notify.send(app, { msg, type, kind: 'signal', sym: msg.split(' ')[0] }); if (app.sidebar && app.sidebar.tab === 'decision') app.sidebar.render(); return; }
      U.toast('🔔 ' + msg, type, 9000);
      const al = app.state.alerts || {};
      if (al.sound !== false) this.beep(type);
      if (al.notify && 'Notification' in window && Notification.permission === 'granted') { try { new Notification(window.APP_CONFIG.appName, { body: msg }); } catch (e) { /* */ } }
      try { if (navigator.vibrate) navigator.vibrate(type === 'err' ? [180, 80, 180] : 120); } catch (e) { /* */ }
      if (app.sidebar && app.sidebar.tab === 'decision') app.sidebar.render();
      if (app.onAlert) app.onAlert(msg, type);
    },
    beep(type) {
      try {
        const A = window.AudioContext || window.webkitAudioContext; if (!A) return;
        this.ctx = this.ctx || new A(); const c = this.ctx;
        [0, 0.18].forEach((t, k) => {
          const o = c.createOscillator(), g = c.createGain();
          o.frequency.value = type === 'err' ? 440 - k * 80 : 660 + k * 220; g.gain.value = 0.06;
          o.connect(g); g.connect(c.destination); o.start(c.currentTime + t); o.stop(c.currentTime + t + 0.14);
        });
      } catch (e) { /* trình duyệt chặn âm thanh khi chưa tương tác */ }
    },
  };

  window.DecisionUI = UI;
})();
