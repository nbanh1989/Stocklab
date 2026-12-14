/* =====================================================================
 * DANH MỤC ĐỀ XUẤT MUA THEO KỲ HẠN (Ngắn · Trung · Dài hạn)
 * ---------------------------------------------------------------------
 * Bước 1: Hội đồng Agent chấm từng mã trong rổ (VN30, VN100, danh mục theo dõi).
 * Bước 2: Lọc qua bộ quy tắc của từng kỳ hạn (bảng RULES — sửa ngưỡng ở đây).
 *         Mã chỉ vào danh mục khi ĐẠT TẤT CẢ quy tắc.
 * Bước 3: Xếp theo điểm đồng thuận, lấy tối đa N mã (cài đặt "Số mã tối đa"),
 *         tỷ trọng theo rủi ro (vốn × %rủi ro ÷ khoảng cắt lỗ), tổng ≤ 100%, phần còn lại giữ tiền.
 * Danh mục tính trên giá đóng cửa phiên gần nhất, dùng cho phiên kế tiếp.
 * Robot đầu tư tự động (paper.js) dùng chính bộ quy tắc này để chọn mã.
 * ===================================================================== */
(function () {
  const RULES = {
    // minValue: giá trị giao dịch bình quân 20 phiên (đồng); minAgreePct: % agent cùng chiều;
    // minRR: lời/lỗ tối thiểu đến MT1; maxStopPct: cắt lỗ tối đa; maxRun5: tăng tối đa 5 phiên (chống mua đuổi);
    // trend: giá phải trên đường này; minMarket: điểm thị trường chung tối thiểu; minHist: số lệnh lịch sử tối thiểu để xét
    short: { minValue: 20e9, minAgreePct: 50, minRR: 1.5, maxStopPct: 7, maxRun5: 10, trend: 'ema20', trendLabel: 'EMA20', minMarket: -30, minHist: 5 },
    medium: { minValue: 10e9, minAgreePct: 50, minRR: 1.8, maxStopPct: 10, maxRun5: 15, trend: 'sma50', trendLabel: 'MA50', minMarket: -30, minHist: 5 },
    long: { minValue: 5e9, minAgreePct: 50, minRR: 2.0, maxStopPct: 18, maxRun5: 20, trend: 'sma200', trendLabel: 'MA200', minMarket: -50, minHist: 3, minValue2: 0 },
  };
  const SCOPES = { VN30: 'VN30', VN30W: 'VN30 + danh mục theo dõi', VN100: 'VN100', WATCH: 'Danh mục theo dõi' };
  const fmtBn = (v) => (v >= 1e9 ? U.num(v / 1e9, v >= 1e10 ? 0 : 1) + ' tỷ' : U.num(v / 1e6, 0) + ' tr');

  // Kiểm tra 1 mã ở 1 kỳ hạn. bars: nến ngày; d: kết quả Agents.decide; h: d.horizons[k]
  // fa: kết quả FA.evaluate (cơ bản); false = bỏ qua (Robot chạy lùi)
  function check(k, bars, d, h, g, fa) {
    const R = RULES[k]; const n = bars.length; const c = bars[n - 1].close;
    const closes = bars.map((b) => b.close);
    const line = R.trend === 'ema20' ? TA.ema(closes, 20) : R.trend === 'sma50' ? TA.sma(closes, 50) : TA.sma(closes, 200);
    const tv = line[n - 1];
    const run5 = n > 6 ? (c / bars[n - 6].close - 1) * 100 : 0;
    const val = MD.avgValue(bars, 20);
    const p = h.plan; const bt = h.bt; const agreePct = h.voters ? (h.agree / h.voters) * 100 : 0;
    const valueAg = (d.agents || []).find((a) => a.id === 'value');
    const C = [];
    const add = (id, label, ok, txt, na) => C.push({ id, label, ok: !!ok, txt, na: !!na });
    add('action', `Hội đồng ${h.abbr} khuyến nghị MUA`, h.cls === 'up', `${h.action} · ${h.score100}/100`);
    add('agree', `≥ ${R.minAgreePct}% agent cùng chiều`, agreePct >= R.minAgreePct, `${h.agree}/${h.voters} agent`);
    add('market', 'Thị trường chung không xấu', d.market.score == null || d.market.score >= R.minMarket, d.market.score == null ? 'chưa có' : `điểm ${Math.round(d.market.score)}`);
    add('liq', `Thanh khoản ≥ ${fmtBn(R.minValue)}/phiên`, val >= R.minValue, `${fmtBn(val)}/phiên`);
    add('trend', `Giá trên ${R.trendLabel}`, tv != null && c >= tv, tv != null ? `${R.trendLabel} ${U.price(tv)}` : 'chưa đủ dữ liệu', tv == null);
    add('zone', 'Giá còn trong vùng mua', c <= p.buyHigh * 1.02, `giá ${U.price(c)} · vùng ${U.price(p.buyLow)}–${U.price(p.buyHigh)}`);
    add('chase', `Chưa tăng nóng (5 phiên ≤ ${R.maxRun5}%)`, run5 <= R.maxRun5, `${U.pct(run5, 1)}`);
    add('rr', `Lời/lỗ đến MT1 ≥ ${R.minRR}`, p.rr >= R.minRR, `R:R ${U.num(p.rr, 1)}`);
    add('stop', `Cắt lỗ ≤ ${R.maxStopPct}%`, -p.stopPct <= R.maxStopPct + 0.01, `${U.pct(p.stopPct, 1)}`);
    if (bt && bt.n >= R.minHist) add('hist', 'Hệ thống từng có lãi trên mã này', bt.exp > 0 && (bt.pf == null || bt.pf >= 1), `${bt.n} lệnh · thắng ${U.num(bt.win, 0)}% · ${U.pct(bt.exp, 1)}/lệnh`);
    else if (h.fit && h.fit.n >= R.minHist) add('hist', 'Hệ thống từng có lãi trên mã này', h.fit.exp > 0, `${h.fit.n} lệnh · ${U.pct(h.fit.exp, 1)}/lệnh (rà soát)`);
    else add('hist', 'Hệ thống từng có lãi trên mã này', true, 'chưa đủ lệnh để đánh giá', true);
    if (k === 'long') add('value', 'Định giá không đắt (agent Giá trị ≥ −10)', !valueAg || valueAg.score == null || valueAg.score >= -10, valueAg && valueAg.score != null ? `điểm ${Math.round(valueAg.score)}` : 'thiếu P/E', !valueAg || valueAg.score == null);
    // lọc cơ bản theo trường phái chuyên gia (fundamentals.js): TH = CAN SLIM, DH = Buffett + giá hợp lý + F-score
    const C0 = window.Setups ? Setups.cfg(window.App) : null;
    const fc = window.FA && C0 ? FA.need(k, fa === undefined ? null : fa, C0) : null;
    if (fc) add('fa', k === 'medium' ? 'Cơ bản: đạt CAN SLIM (O\'Neil)' : 'Cơ bản: chất lượng (Buffett) + giá hợp lý (Graham/Lynch/Greenblatt) + F-score', fc.ok, fc.t.replace(/^Cơ bản (TH|DH)[^:]*: /, ''), fc.na);
    // cổng xác suất cao (setups.js): đồng thuận cao + mẫu hình đã kiểm định có lợi thế + xác suất thắng đạt ngưỡng
    if (g && g.cfg && g.cfg.on && g.horizons[k]) {
      const x = g.horizons[k]; const why = x.checks.filter((c) => !c.ok && !c.na).map((c) => c.t)[0];
      add('hc', `Xác suất cao & đồng thuận cao (thắng ≥ ${Setups.winNeed(g.cfg, k)}%, đồng thuận ≥ ${g.cfg.minAgree}%)`, x.pass, x.pass ? `thắng ${U.num(x.p, 0)}% (${x.n} lần) · ${x.best.s.abbr}` : (g.statsDate ? why || 'chưa đạt' : 'chưa kiểm định mẫu hình'));
    }
    const failed = C.filter((x) => !x.ok && !x.na);
    return { checks: C, pass: failed.length === 0, failed: failed.map((x) => x.id), val, run5 };
  }

  // Tóm tắt 1 mã cho bảng (gọn để lưu)
  function row(sym, bars, d, g, fa) {
    const n = bars.length; const b = bars[n - 1]; const pv = bars[n - 2] || b;
    const out = { sym, price: b.close, pct: (b.close / pv.close - 1) * 100, day: MD.iso(b.time), hz: {},
      fa: fa ? { grade: fa.grade, score: fa.score, th: fa.th.pass, dh: fa.dh.pass, cs: `${fa.styles.canslim.ok}/${fa.styles.canslim.n}`, bf: `${fa.styles.buffett.ok}/${fa.styles.buffett.n}` } : null };
    for (const [k, h] of Object.entries(d.horizons)) {
      const ck = check(k, bars, d, h, g, fa || null);
      const gx = g && g.horizons[k];
      out.hz[k] = {
        hc: gx ? { pass: gx.pass, p: gx.p, lo: gx.lo, n: gx.n, setup: gx.best ? gx.best.s.abbr : null, label: gx.label } : null,
        score: h.score, score100: h.score100, action: h.action, cls: h.cls, agree: h.agree, voters: h.voters,
        plan: (({ buyLow, buyHigh, entry, stop, t1, t2, rr, stopPct, t1Pct, t2Pct }) => ({ buyLow, buyHigh, entry, stop, t1, t2, rr, stopPct, t1Pct, t2Pct }))(h.plan),
        // tỷ trọng theo rủi ro trước khi làm tròn lô (để mã giá cao không bị 0% khi vốn nhỏ)
        weight: h.size ? Math.min(h.size.rawWeight, d.risk.maxWeight) * h.size.aF * h.size.mF * h.size.fitF : 0,
        bt: h.bt ? { n: h.bt.n, win: h.bt.win, exp: h.bt.exp, pf: h.bt.pf } : null, fitBad: h.fitBad,
        checks: ck.checks, pass: ck.pass, failed: ck.failed, val: ck.val,
      };
    }
    return out;
  }

  // Lập danh mục cho từng kỳ hạn từ các dòng đã chấm
  function build(rows, risk) {
    const H = {};
    for (const k of Object.keys(RULES)) {
      const ok = rows.filter((r) => r.hz[k] && r.hz[k].pass).sort((a, b) => b.hz[k].score - a.hz[k].score || b.hz[k].plan.rr - a.hz[k].plan.rr);
      const picks = ok.slice(0, risk.maxPositions || 8).map((r) => ({ sym: r.sym, w: Math.max(r.hz[k].weight, 0) }));
      const sum = picks.reduce((a, p) => a + p.w, 0); const f = sum > 100 ? 100 / sum : 1;
      picks.forEach((p) => { p.w *= f; const r = rows.find((x) => x.sym === p.sym); const px = r.hz[k].plan.entry || r.price; p.odd = Math.floor((risk.capital * p.w / 100) / px); p.shares = Math.floor(p.odd / 100) * 100; p.value = p.shares * px; });
      const near = rows.filter((r) => r.hz[k] && !r.hz[k].pass && r.hz[k].failed.length <= 2 && r.hz[k].cls === 'up').sort((a, b) => a.hz[k].failed.length - b.hz[k].failed.length || b.hz[k].score - a.hz[k].score).slice(0, 8).map((r) => r.sym);
      H[k] = { picks, extra: ok.slice(risk.maxPositions || 8).map((r) => r.sym), near, cash: Math.max(0, 100 - picks.reduce((a, p) => a + p.w, 0)) };
    }
    return H;
  }

  async function universe(scope, app) {
    const wl = ((app && app.state && app.state.watchlist) || []).filter((s) => !U.isIndex(s));
    if (scope === 'WATCH') return [...new Set(wl)];
    if (scope === 'VN100') { const l = await DataAPI.indexMembers('VN100'); return [...new Set((l && l.length > 40 ? l : await DataAPI.indexMembers('VN30')))]; }
    const v30 = await DataAPI.indexMembers('VN30');
    return scope === 'VN30W' ? [...new Set([...v30, ...wl])] : v30;
  }

  async function run({ scope = 'VN30W', app, risk, onProgress } = {}) {
    risk = { ...Agents.DEFAULT_RISK, ...(risk || (app && app.state.risk) || {}) };
    const syms = (await universe(scope, app)).slice(0, 120);
    const index = await MD.daily('VNINDEX', { years: 5, minFresh: 60 }); TD.set(index);
    const tuned = Optimizer.get();
    const data = await MD.many(syms, async (s) => ({ bars: await MD.daily(s, { years: 5, minFresh: 60 }), ...(await MD.ratios(s)), fa: window.FA ? await FA.get(s).catch(() => null) : null }), (k, n, s) => onProgress && onProgress(`Tải giá & báo cáo tài chính ${s}`, k, n * 2));
    const rows = []; let k = 0;
    for (const s of syms) {
      k++; const x = data[s];
      if (onProgress && k % 3 === 0) { onProgress(`Hội đồng chấm ${s}`, syms.length + k, syms.length * 2); await new Promise((r) => setTimeout(r, 0)); }
      if (!x || !x.bars || x.bars.length < 120) continue;
      try {
        const d = Agents.decide(x.bars, { index, pe: x.pe, pb: x.pb, risk, tuned, symbol: s });
        const fe = x.fa && window.FA ? FA.evaluate(x.fa, { bars: x.bars, index }) : null; if (fe && window.FA) FA.ev[s] = fe;
        let g = null; try { if (d) g = Setups.gate(d, Setups.scan(x.bars, index), index, app, s, fe); } catch (e) { /* */ }
        if (d) rows.push(row(s, x.bars, d, g, fe));
      } catch (e) { console.warn('screener', s, e); }
    }
    const lastBar = index.length ? MD.iso(index[index.length - 1].time) : U.todayISO();
    const res = {
      at: Date.now(), day: lastBar, forSession: Optimizer.nextSession(), scope, n: syms.length, risk: { capital: risk.capital, maxPositions: risk.maxPositions, riskPct: risk.riskPct, maxWeight: risk.maxWeight },
      tentative: U.isTradingTime() && lastBar === TD.today(), demo: DataAPI.demo, tuned: tuned ? tuned.date : null,
      rows, horizons: build(rows, risk),
    };
    U.store.set('picks', res);
    return res;
  }

  /* ============================ GIAO DIỆN ============================ */
  const UI = {};
  const hzOf = (k) => Agents.HORIZONS[k];
  UI.get = () => U.store.get('picks', null);
  UI.stale = (res) => !res || (TD.lastClosed() && res.day < TD.lastClosed()) || Date.now() - res.at > 12 * 3600e3;

  UI.html = (app, compact) => {
    const st = app.picks || {}; const res = st.res || UI.get();
    const k = st.hz || U.store.get('picksHz', 'medium');
    const scope = U.store.get('picksScope', 'VN30W');
    const prog = st.running ? `<div class="rv-prog"><i style="width:${st.total ? (st.done / st.total) * 100 : 4}%"></i></div><div class="muted small">${U.esc(st.label || '')}</div>` : '';
    const head = `
      <div class="toolbar-line">
        <select class="input sm" data-pk-scope>${Object.entries(SCOPES).map(([v, l]) => `<option value="${v}" ${scope === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
        <button class="btn sm primary" data-pk="run" ${st.running ? 'disabled' : ''}>${U.icon('refresh', 13)} ${st.running ? 'Đang lọc…' : 'Lọc lại'}</button>
        ${res ? `<span class="muted small">Giá đóng cửa ${U.esc(res.day.split('-').reverse().join('/'))} · ${res.rows.length}/${res.n} mã · dùng cho phiên ${U.esc(res.forSession.split('-').reverse().join('/'))}</span>` : ''}
        ${res && res.tentative ? '<span class="tag ref">⏳ tạm tính trong phiên</span>' : ''}
        ${res && res.demo ? '<span class="tag ref">dữ liệu mẫu</span>' : ''}
      </div>${prog}`;
    if (!res) return head + '<div class="empty">Bấm <b>Lọc lại</b> để Hội đồng Agent chấm cả rổ và lập danh mục đề xuất mua cho 3 kỳ hạn.<br><small>VN30 + danh mục theo dõi mất khoảng 20–60 giây.</small></div>';
    if (res.demo) return head + '<div class="note"><b class="ref">Đang dùng dữ liệu mẫu</b>: danh mục đề xuất bị khoá (giá không có thật).</div>';
    const H = res.horizons[k]; const R = RULES[k]; const hz = hzOf(k);
    const byS = Object.fromEntries(res.rows.map((r) => [r.sym, r]));
    const tabs = `<div class="seg pk-tabs">${Object.keys(RULES).map((x) => `<button data-pk-hz="${x}" class="${x === k ? 'on' : ''}" style="${x === k ? `--hc:${hzOf(x).color}` : ''}">${hzOf(x).label} <b>${res.horizons[x].picks.length}</b></button>`).join('')}</div>`;
    const rules = `<details class="pk-rules"><summary>${U.icon('filter', 13)} Quy tắc sàng lọc ${hz.label} (mã phải đạt tất cả)</summary><ol>
      <li>Hội đồng Agent ${hz.abbr} cho <b>MUA</b> hoặc <b>MUA MẠNH</b> (điểm ≥ ${Math.round((Agents.params(k, Optimizer.get()).entry + 100) / 2)}/100)</li>
      <li>Ít nhất ${R.minAgreePct}% agent cùng chiều tăng</li><li>Thị trường chung không xấu (điểm ≥ ${R.minMarket})</li>
      <li>Thanh khoản bình quân 20 phiên ≥ ${fmtBn(R.minValue)}</li><li>Giá đóng cửa trên ${R.trendLabel}</li>
      <li>Giá còn trong vùng mua (không quá cận trên 2%)</li><li>Không tăng quá ${R.maxRun5}% trong 5 phiên (chống mua đuổi)</li>
      <li>Lời/lỗ đến mục tiêu 1 ≥ ${R.minRR}</li><li>Cắt lỗ không quá ${R.maxStopPct}% dưới giá vào</li>
      <li>Kiểm định quá khứ: hệ thống có lãi trên chính mã này (≥ ${R.minHist} lệnh; chưa đủ lệnh thì bỏ qua)</li>
      ${k === 'long' ? '<li>Định giá không đắt (agent Giá trị ≥ −10)</li>' : ''}
      ${Setups.cfg(app).fa !== false && k === 'medium' ? "<li><b>Cơ bản – CAN SLIM (O'Neil):</b> LN ròng quý gần nhất tăng ≥ 25% và LN tăng bình quân ≥ 25%/năm trong 3 năm (bắt buộc), cùng ≥ 70% các tiêu chí: tăng tốc, doanh thu, ROE ≥ 17%, gần đỉnh 52 tuần, cầu > cung, mạnh hơn VN-Index, có dòng tiền tổ chức/nước ngoài, thị trường thuận</li>" : ''}
      ${Setups.cfg(app).fa !== false && k === 'long' ? '<li><b>Cơ bản – chất lượng + giá hợp lý:</b> đạt bộ Buffett (ROE ≥ 15% liên tục 3 năm, LN đều, ít nợ, biên LN tốt, có tiền thật, P/E ≤ trung bình 5 năm) <b>và</b> ít nhất 1 trong Graham (P/E ≤ 15, P/E×P/B ≤ 22,5…), Lynch (PEG ≤ 1…), Greenblatt (ROIC ≥ 15%, lợi suất LN ≥ 8%) <b>và</b> F-score Piotroski ≥ 6/9</li>' : ''}
      ${Setups.cfg(app).on ? `<li><b>Cổng xác suất cao:</b> ≥ ${Setups.cfg(app).minAgree}% agent đồng thuận, có mẫu hình chuyên gia vừa xuất hiện và đã kiểm định có lợi thế trên dữ liệu VN, xác suất chạm MT1 trước cắt lỗ ≥ ${Setups.winNeed(Setups.cfg(app), k)}%, không có cảnh báo phân phối, VN-Index < ${Setups.cfg(app).maxMktDist} phiên phân phối/25 (chỉnh ở Rà soát)</li>` : ''}</ol>
      <div class="muted small">Sửa ngưỡng trong <code>js/screener.js</code> (bảng RULES).</div></details>`;
    const cap = res.risk.capital;
    const alloc = H.picks.length ? `<div class="alloc-bar">${H.picks.map((p, i) => `<i style="width:${p.w}%;background:hsl(${(i * 47 + (k === 'short' ? 190 : k === 'medium' ? 35 : 260)) % 360} 70% 55%)" title="${p.sym} ${U.num(p.w, 1)}%">${p.w >= 6 ? p.sym : ''}</i>`).join('')}<i class="cash" style="width:${H.cash}%">${H.cash >= 10 ? 'Tiền ' + U.num(H.cash, 0) + '%' : ''}</i></div>` : '';
    const bt = (x) => (x.bt && x.bt.n ? `${U.num(x.bt.win, 0)}% · ${U.pct(x.bt.exp, 1)}` : '—');
    const list = H.picks.length ? (compact
      ? H.picks.map((p, i) => { const r = byS[p.sym], x = r.hz[k], pl = x.plan; return `
        <div class="pk-card" data-open="${p.sym}">
          <div class="pk-c1"><b>${i + 1}. ${p.sym}</b><span class="pill up">${x.action} ${x.score100}</span><span class="${U.cls(r.pct)}">${U.price(r.price, p.sym)} ${U.pct(r.pct)}</span></div>
          <div class="pk-c2"><div>Vùng mua<b>${U.price(pl.buyLow)}–${U.price(pl.buyHigh)}</b></div><div>Cắt lỗ<b class="down">${U.price(pl.stop)}</b></div><div>MT1<b class="up">${U.price(pl.t1)}</b></div></div>
          <div class="pk-c3"><span>Tỷ trọng <b>${U.num(p.w, 1)}%</b> · ${p.shares ? U.num(p.shares, 0) + ' cp' : 'lô lẻ ' + U.num(p.odd, 0) + ' cp'}</span><span class="muted">R:R ${U.num(pl.rr, 1)}${x.hc && x.hc.p != null ? ` · XS thắng <b class="up">${U.num(x.hc.p, 0)}%</b> (${U.esc(x.hc.setup || '')})` : ''}${r.fa ? ` · cơ bản <b>${r.fa.grade}</b>` : ''}</span>
          <button class="btn xs primary" data-pk-buy="${p.sym}|${k}">Mua ảo</button></div></div>`; }).join('')
      : `<div class="scroll"><table class="tbl pk"><thead><tr><th>#</th><th>Mã</th><th>Điểm</th><th>Giá</th><th>Vùng mua</th><th>Cắt lỗ</th><th>MT1</th><th>MT2</th><th>R:R</th><th title="Xác suất chạm MT1 trước cắt lỗ của mẫu hình tốt nhất đang có (đo trên dữ liệu VN)">XS thắng</th><th title="Điểm cơ bản theo bộ lọc chuyên gia (A tốt nhất); TH: số tiêu chí CAN SLIM đạt; DH: số tiêu chí Buffett đạt">Cơ bản</th><th>Tỷ trọng</th><th>Số CP*</th><th title="Kiểm định quá khứ của hệ thống trên mã: tỷ lệ thắng · kỳ vọng mỗi lệnh">Lịch sử</th><th></th></tr></thead><tbody>
        ${H.picks.map((p, i) => { const r = byS[p.sym], x = r.hz[k], pl = x.plan; return `<tr data-open="${p.sym}">
          <td>${i + 1}</td><td><b>${p.sym}</b></td><td><span class="pill up">${x.action === 'MUA MẠNH' ? 'M+' : 'M'} ${x.score100}</span></td>
          <td class="${U.cls(r.pct)}">${U.price(r.price, p.sym)}<small> ${U.pct(r.pct)}</small></td><td>${U.price(pl.buyLow)}–${U.price(pl.buyHigh)}</td>
          <td class="down">${U.price(pl.stop)}<small> ${U.pct(pl.stopPct, 1)}</small></td><td class="up">${U.price(pl.t1)}</td><td class="up">${U.price(pl.t2)}</td><td>${U.num(pl.rr, 1)}</td><td>${x.hc && x.hc.p != null ? `<b class="up">${U.num(x.hc.p, 0)}%</b><small> ${U.esc(x.hc.setup || '')}</small>` : '—'}</td><td>${r.fa ? `<b>${r.fa.grade}</b><small> ${k === 'medium' ? 'CS ' + r.fa.cs : k === 'long' ? 'BF ' + r.fa.bf : r.fa.score ?? ''}</small>` : '—'}</td>
          <td><b>${U.num(p.w, 1)}%</b></td><td>${p.shares ? U.num(p.shares, 0) : `<span class="muted" title="Vốn nhỏ so với giá: mua lô lẻ hoặc tăng vốn">lẻ ${U.num(p.odd, 0)}</span>`}</td><td>${bt(x)}</td>
          <td><button class="btn xs primary" data-pk-buy="${p.sym}|${k}">Mua ảo</button></td></tr>`; }).join('')}</tbody></table></div>`)
      : `<div class="empty">Hôm nay không có mã nào đạt đủ quy tắc ${hz.label}. Giữ tiền cũng là một quyết định — không mua cho bằng được.</div>`;
    const noStats = Setups.cfg(app).on && !U.store.get('setupStats', null);
    const near = H.near.length ? `<details class="pk-near"><summary>Gần đạt (${H.near.length}) — Hội đồng cho MUA nhưng trượt 1–2 quy tắc</summary>
      ${H.near.map((s) => { const x = byS[s].hz[k]; return `<div class="pk-nr" data-open="${s}"><b>${s}</b> <span class="pill up">${x.score100}</span> <span class="down small">${x.checks.filter((c) => !c.ok && !c.na).map((c) => `✗ ${U.esc(c.label)} (${U.esc(c.txt)})`).join(' · ')}</span></div>`; }).join('')}</details>` : '';
    return `${head}${tabs}${rules}
      <div class="pk-sum"><span style="color:${hz.color}"><b>${hz.label}</b> ${hz.range}</span><span>${H.picks.length} mã đạt${H.extra.length ? ` (+${H.extra.length} mã đạt nhưng vượt số mã tối đa ${res.risk.maxPositions})` : ''}</span><span>Giữ tiền ${U.num(H.cash, 0)}%</span></div>
      ${noStats ? '<div class="note"><b class="ref">Chưa kiểm định mẫu hình</b>: cổng xác suất cao cần kết quả kiểm định (Rà soát → Kiểm định mẫu hình chuyên gia; app tự chạy khi có dữ liệu thật). Trong lúc chờ, danh mục có thể trống.</div>' : ''}
      ${alloc}${list}${near}
      <div class="note">* Số cổ phiếu tính cho vốn ${U.num(cap / 1e6, 0)} triệu (sửa ở Vốn & rủi ro), rủi ro ${res.risk.riskPct}%/lệnh, tối đa ${res.risk.maxWeight}%/mã, làm tròn lô 100. Mua chia 2–3 lần trong vùng mua, đặt cắt lỗ ngay sau khi khớp. Danh mục là gợi ý tự động từ dữ liệu quá khứ, không phải lời khuyên đầu tư.</div>`;
  };

  UI.run = async (app) => {
    if (app.picks && app.picks.running) return;
    app.picks = { ...(app.picks || {}), running: true, label: 'Chuẩn bị', done: 0, total: 0 };
    const redraw = () => app.renderPicks && app.renderPicks();
    redraw();
    try {
      const res = await run({ scope: U.store.get('picksScope', 'VN30W'), app, risk: app.state.risk, onProgress: (label, done, total) => { Object.assign(app.picks, { label, done, total }); redraw(); } });
      app.picks = { ...app.picks, running: false, res };
      const c = Object.values(res.horizons).map((h) => h.picks.length);
      U.toast(`Danh mục đề xuất: NH ${c[0]} · TH ${c[1]} · DH ${c[2]} mã`, 'ok', 3500);
    } catch (e) { console.error(e); app.picks = { ...app.picks, running: false }; U.toast('Lỗi lọc danh mục: ' + e.message, 'err', 5000); }
    redraw();
  };

  UI.onClick = (app, e) => {
    const r = e.target.closest('[data-pk]'); if (r && r.dataset.pk === 'run') { UI.run(app); return true; }
    const hz = e.target.closest('[data-pk-hz]'); if (hz) { app.picks = { ...(app.picks || {}), hz: hz.dataset.pkHz }; U.store.set('picksHz', hz.dataset.pkHz); app.renderPicks && app.renderPicks(); return true; }
    const b = e.target.closest('[data-pk-buy]');
    if (b) {
      e.stopPropagation();
      const [sym, k] = b.dataset.pkBuy.split('|'); const res = (app.picks && app.picks.res) || UI.get(); const r = res && res.rows.find((x) => x.sym === sym);
      if (r && window.PaperUI) PaperUI.orderDialog(app, { sym, side: 'buy', hz: k, plan: r.hz[k].plan, weight: (res.horizons[k].picks.find((p) => p.sym === sym) || {}).w, price: r.price, source: 'Danh mục đề xuất' });
      return true;
    }
    return false;
  };
  UI.onChange = (app, e) => { if (e.target.matches('[data-pk-scope]')) { U.store.set('picksScope', e.target.value); return true; } return false; };

  window.Screener = { RULES, SCOPES, check, row, build, run, universe };
  window.PicksUI = UI;
})();
