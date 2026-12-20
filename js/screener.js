/* =====================================================================
 * DANH MỤC ĐỀ XUẤT MUA THEO KỲ HẠN (Ngắn · Trung · Dài hạn)
 * ---------------------------------------------------------------------
 * Bước 1: Hội đồng Agent chấm từng mã trong rổ (VN30, VN100, danh mục theo dõi).
 *         Riêng T+ (lướt sóng 2–15 phiên): xét tín hiệu Robot T+ (MACD & SMA20, RVOL) vừa xuất hiện.
 * Bước 2: Lọc qua bộ quy tắc của từng kỳ hạn (bảng RULES — sửa ngưỡng ở đây).
 *         Mã chỉ vào danh mục khi ĐẠT TẤT CẢ quy tắc.
 * Bước 3: Xếp theo điểm đồng thuận, lấy tối đa N mã (cài đặt "Số mã tối đa"),
 *         tỷ trọng theo rủi ro (vốn × %rủi ro ÷ khoảng cắt lỗ), tổng ≤ 100%, phần còn lại giữ tiền.
 * Danh mục tính trên giá đóng cửa phiên gần nhất, dùng cho phiên kế tiếp. Trong giờ giao dịch app tự
 * lọc lại mỗi vài phút trên giá đang khớp (nhãn "tạm tính") và báo khi có mã mới đạt (PicksUI.auto).
 * Robot đầu tư tự động (paper.js) dùng chính bộ quy tắc này để chọn mã.
 * ===================================================================== */
(function () {
  const RULES = {
    // T+: fresh = tín hiệu mua T+ xuất hiện trong bao nhiêu phiên gần nhất; maxExt: giá cách MA20 tối đa (%);
    // maxDay: tăng tối đa trong phiên (%) — tránh mua sát trần; cắt lỗ = min(1,5 ATR, 7%), MT1 = 1,5R, MT2 = 3R
    // (đúng cách đo xác suất thắng của mẫu hình T+ trong setups.js)
    tplus: { minValue: 20e9, fresh: 2, maxExt: 6, maxDay: 5, minMarket: -30, stopAtr: 1.5, maxStop: 7, R1: 1.5, R2: 3 },
    // minValue: giá trị giao dịch bình quân 20 phiên (đồng); minAgreePct: % agent cùng chiều;
    // minRR: lời/lỗ tối thiểu đến MT1; maxStopPct: cắt lỗ tối đa; maxRun5: tăng tối đa 5 phiên (chống mua đuổi);
    // trend: giá phải trên đường này; minMarket: điểm thị trường chung tối thiểu; minHist: số lệnh lịch sử tối thiểu để xét
    short: { minValue: 20e9, minAgreePct: 50, minRR: 1.5, maxStopPct: 7, maxRun5: 10, trend: 'ema20', trendLabel: 'EMA20', minMarket: -30, minHist: 5 },
    medium: { minValue: 10e9, minAgreePct: 50, minRR: 1.8, maxStopPct: 10, maxRun5: 15, trend: 'sma50', trendLabel: 'MA50', minMarket: -30, minHist: 5 },
    long: { minValue: 5e9, minAgreePct: 50, minRR: 2.0, maxStopPct: 18, maxRun5: 20, trend: 'sma200', trendLabel: 'MA200', minMarket: -50, minHist: 3, minValue2: 0 },
  };
  const SCOPES = { VN30: 'VN30', VN30W: 'VN30 + danh mục theo dõi', VN100: 'VN100', WATCH: 'Danh mục theo dõi' };
  const HZT = { key: 'tplus', label: 'Lướt T+', abbr: 'T+', color: '#f472b6', range: '2–15 phiên' };
  const hzInfo = (k) => (k === 'tplus' ? HZT : Agents.HORIZONS[k]);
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

  // ---------- T+ ----------
  // Kế hoạch T+ giống hệt cách kiểm định tín hiệu T+ (setups.js): vào giá hiện tại, cắt lỗ min(1,5 ATR, 7%), MT1 1,5R, MT2 3R
  function tplusPlan(c, atr) {
    const R = RULES.tplus; const risk = Math.max(c * 0.01, Math.min((atr || c * 0.02) * R.stopAtr, c * R.maxStop / 100));
    const stop = MD.round(c - risk, 'HOSE', 'down'), t1 = MD.round(c + R.R1 * risk, 'HOSE', 'up'), t2 = MD.round(c + R.R2 * risk, 'HOSE', 'up');
    return { buyLow: MD.round(c * 0.99, 'HOSE', 'down'), buyHigh: MD.round(c * 1.01, 'HOSE', 'down'), entry: c, stop, t1, t2, rr: (t1 - c) / Math.max(1, c - stop),
      stopPct: (stop / c - 1) * 100, t1Pct: (t1 / c - 1) * 100, t2Pct: (t2 / c - 1) * 100 };
  }
  // Tín hiệu T+ mới: lần MUA gần nhất của Robot T+ nằm trong `fresh` phiên cuối và điều kiện mua vẫn còn
  function tplusFresh(bars) {
    const n = bars.length; const R = RULES.tplus; if (n < 40) return { fresh: false, ago: null, rvol: null, sell: false };
    const T = Signals.tplusConds(bars); const now = T.buy(n - 1);
    // lần gần nhất Robot T+ chuyển sang MUA (sự kiện cuối cùng phải là MUA)
    const ev = Signals.run('tplus', bars.slice(-260)); const off = n - Math.min(n, 260); const le = ev[ev.length - 1];
    const last = le && le.type === 'buy' ? le.i + off : null;
    const ago = last == null ? null : n - 1 - last;
    return { fresh: now && ago != null && ago < R.fresh, now, ago, rvol: T.rv(n - 1), sell: T.sell(n - 1) };
  }
  // Kiểm tra quy tắc T+. d: Agents.decide; g: Setups.gate; app: để đọc cấu hình cổng xác suất cao
  function tplusCheck(bars, d, g, app, sym) {
    const R = RULES.tplus; const n = bars.length; const c = bars[n - 1].close; const pv = bars[n - 2] || bars[n - 1];
    const h = d.horizons.short; const f = tplusFresh(bars);
    const ma = TA.sma(bars.map((b) => b.close), 20)[n - 1]; const ext = ma ? (c / ma - 1) * 100 : null; const dayPct = (c / pv.close - 1) * 100;
    const val = MD.avgValue(bars, 20); const plan = tplusPlan(c, d.atr);
    const C0 = window.Setups ? Setups.cfg(app || window.App) : { on: false };
    const st = U.store.get('setupStats', null);
    const e = C0.on && g ? Setups.evidence('tplus', g.mkt, st, C0.minN) : null;
    const per = st && st.per && st.per[sym] ? st.per[sym].tplus : null;
    const symBad = !!(per && e && per.n >= 10 && e.base != null && per.win < e.base - 10);
    const prob = per && per.n >= 10 ? per.win : e ? e.win : null;
    const C = []; const add = (id, label, ok, txt, na) => C.push({ id, label, ok: !!ok, txt, na: !!na });
    add('sig', 'Tín hiệu MUA T+ mới (MACD trên tín hiệu, giá trên MA20, nến tăng, KL ≥ 0,85× TB)', f.fresh,
      f.fresh ? `${f.ago ? 'phiên trước' : 'hôm nay'} · KL ${U.num(f.rvol || 0, 2)}× TB` : f.sell ? 'đang có tín hiệu BÁN T+' : f.now ? `tín hiệu đã ${f.ago} phiên (muộn)` : 'chưa có tín hiệu');
    add('council', 'Hội đồng NH không khuyến nghị BÁN', h && h.cls !== 'down', h ? `${h.action} · ${h.score100}/100` : '—');
    add('market', 'Thị trường chung không xấu', d.market.score == null || d.market.score >= R.minMarket, d.market.score == null ? 'chưa có' : `điểm ${Math.round(d.market.score)}`);
    add('liq', `Thanh khoản ≥ ${fmtBn(R.minValue)}/phiên`, val >= R.minValue, `${fmtBn(val)}/phiên`);
    add('ext', `Giá cách MA20 ≤ ${R.maxExt}% (không mua đuổi)`, ext != null && ext <= R.maxExt, ext == null ? '—' : `${U.pct(ext, 1)} so với MA20`);
    add('ceil', `Chưa sát trần (tăng < ${R.maxDay}% trong phiên)`, dayPct < R.maxDay, U.pct(dayPct, 1));
    if (C0.on) {
      add('dist', 'Không có cảnh báo bán/phân phối (mã và VN-Index)', g && !g.distWarn.length && !(g.mktDist != null && g.mktDist >= C0.maxMktDist),
        !g ? '—' : g.distWarn.length ? g.distWarn.map((a) => a.s.abbr).join(', ') : g.mktDist != null && g.mktDist >= C0.maxMktDist ? `VN-Index ${g.mktDist} phiên phân phối` : 'không có');
      const need = Setups.winNeed(C0, 'short'); const relax = !!U.store.get('picksTplusRef', false); // "T+ tham khảo": chỉ hiện, không bắt buộc
      add('hc', `Tín hiệu T+ đã kiểm định có lợi thế, xác suất chạm MT1 ≥ ${need}%${relax ? ' (đang tắt — chế độ tham khảo)' : ''}`, !!(e && e.edgeOk && e.win >= need && !symBad),
        !st ? 'chưa kiểm định mẫu hình' : !e ? 'chưa có số liệu' : `thắng ${U.num(e.win, 0)}% (${e.n} lần, ${e.regime}; ngẫu nhiên ${U.num(e.base, 0)}%)${per ? ` · mã này ${U.num(per.win, 0)}%/${per.n} lần` : ''}${e.edgeOk ? '' : ' · chưa có lợi thế'}${symBad ? ' · mã này phản ứng kém' : ''}`, relax);
    }
    const failed = C.filter((x) => !x.ok && !x.na);
    const risk = d.risk || Agents.DEFAULT_RISK; const mF = h && h.size ? h.size.mF : 0.75;
    const weight = Math.min(risk.maxWeight, (risk.riskPct / Math.max(0.5, -plan.stopPct)) * 100) * mF;
    return { checks: C, pass: failed.length === 0, failed: failed.map((x) => x.id), val, plan, fresh: f, prob, probN: per && per.n >= 10 ? per.n : e ? e.n : null, weight };
  }

  // Tóm tắt 1 mã cho bảng (gọn để lưu)
  function row(sym, bars, d, g, fa) {
    const n = bars.length; const b = bars[n - 1]; const pv = bars[n - 2] || b;
    const cl = bars.map((x) => x.close); const s50 = TA.sma(cl, 50)[n - 1], s200 = TA.sma(cl, 200)[n - 1];
    const hi52 = Math.max(...bars.slice(-250).map((x) => x.high)); const r63 = n > 64 ? (b.close / bars[n - 64].close - 1) * 100 : null;
    const out = { sym, price: b.close, pct: (b.close / pv.close - 1) * 100, day: MD.iso(b.time), hz: {},
      lead: { s50, s200, fromHigh: (b.close / hi52 - 1) * 100, r63, val: MD.avgValue(bars, 20) },
      fa: fa ? { grade: fa.grade, score: fa.score, th: fa.th.pass, dh: fa.dh.pass, cs: `${fa.styles.canslim.ok}/${fa.styles.canslim.n}`, bf: `${fa.styles.buffett.ok}/${fa.styles.buffett.n}` } : null };
    if (d.horizons.short) {
      const t = tplusCheck(bars, d, g, window.App, sym); const h = d.horizons.short;
      out.hz.tplus = {
        hc: t.prob != null ? { pass: t.pass, p: t.prob, n: t.probN, setup: 'T+' } : null,
        score: h.score, score100: h.score100, action: t.fresh.fresh ? 'MUA T+' : t.fresh.sell ? 'BÁN T+' : '—', cls: t.fresh.fresh ? 'up' : t.fresh.sell ? 'down' : 'ref',
        agree: h.agree, voters: h.voters, plan: t.plan, weight: t.weight, rvol: t.fresh.rvol, ago: t.fresh.ago,
        bt: null, checks: t.checks, pass: t.pass, failed: t.failed, val: t.val,
      };
    }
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
      const prob = (r) => (r.hz[k].hc && r.hz[k].hc.p != null ? r.hz[k].hc.p : -1);
      const ok = rows.filter((r) => r.hz[k] && r.hz[k].pass).sort(k === 'tplus'
        ? (a, b) => prob(b) - prob(a) || (b.hz[k].rvol || 0) - (a.hz[k].rvol || 0)
        : (a, b) => b.hz[k].score - a.hz[k].score || b.hz[k].plan.rr - a.hz[k].plan.rr);
      const picks = ok.slice(0, risk.maxPositions || 8).map((r) => ({ sym: r.sym, w: Math.max(r.hz[k].weight, 0) }));
      const sum = picks.reduce((a, p) => a + p.w, 0); const f = sum > 100 ? 100 / sum : 1;
      picks.forEach((p) => { p.w *= f; const r = rows.find((x) => x.sym === p.sym); const px = r.hz[k].plan.entry || r.price; p.odd = Math.floor((risk.capital * p.w / 100) / px); p.shares = Math.floor(p.odd / 100) * 100; p.value = p.shares * px; });
      // gần đạt: trượt ≤ 2 quy tắc; riêng T+ liệt kê mọi mã đang có tín hiệu MUA T+
      const near = rows.filter((r) => r.hz[k] && !r.hz[k].pass && r.hz[k].failed.length <= (k === 'tplus' ? 99 : 2) && r.hz[k].cls === 'up').sort((a, b) => a.hz[k].failed.length - b.hz[k].failed.length || b.hz[k].score - a.hz[k].score).slice(0, 8).map((r) => r.sym);
      H[k] = { picks, extra: ok.slice(risk.maxPositions || 8).map((r) => r.sym), near, cash: Math.max(0, 100 - picks.reduce((a, p) => a + p.w, 0)) };
    }
    return H;
  }

  // Cổ phiếu dẫn dắt (O'Neil/Minervini): mạnh hơn VN-Index 3 tháng, giá trên MA50 và MA200, cách đỉnh 52 tuần ≤ 25%,
  // đủ thanh khoản. Dùng làm danh sách chờ mua khi thị trường chưa xác nhận tăng.
  function leaders(rows, index) {
    const n = index.length; const ir = n > 64 ? (index[n - 1].close / index[n - 64].close - 1) * 100 : 0;
    const ok = rows.filter((r) => r.lead && r.lead.r63 != null && r.lead.s50 && r.lead.s200 && r.price > r.lead.s50 && r.price > r.lead.s200 && r.lead.fromHigh >= -25 && r.lead.val >= 10e9 && r.lead.r63 > ir);
    return ok.sort((a, b) => b.lead.r63 - a.lead.r63).slice(0, 8).map((r) => ({ sym: r.sym, rs: r.lead.r63 - ir, fromHigh: r.lead.fromHigh }));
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
      if (x && x.bars && x.bars.length > 1300) x.bars = x.bars.slice(-1300); // ~5 năm là đủ; bộ đệm có thể giữ 11 năm sau khi kiểm định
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
      tentative: U.isTradingTime() && lastBar === TD.today(), demo: DataAPI.demo, src: DataAPI.source, tuned: tuned ? tuned.date : null,
      rows, horizons: build(rows, risk), regime: window.Setups && Setups.regime ? Setups.regime(index) : null, leaders: leaders(rows, index),
    };
    U.store.set('picks', res);
    return res;
  }

  /* ============================ GIAO DIỆN ============================ */
  const UI = {};
  const hzOf = hzInfo;
  const AUTO_DEF = { on: true, min: 5 };
  UI.autoCfg = () => ({ ...AUTO_DEF, ...(U.store.get('picksAuto', {}) || {}) });
  const hhmm = (t) => { const d = new Date(t + 7 * 3600e3); return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`; };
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
        ${res ? (res.tentative
          ? `<span class="muted small">Giá lúc ${hhmm(res.at)} hôm nay · ${res.rows.length}/${res.n} mã</span><span class="tag ref">⏳ tạm tính trong phiên</span>`
          : `<span class="muted small">Giá đóng cửa ${U.esc(res.day.split('-').reverse().join('/'))} · ${res.rows.length}/${res.n} mã · dùng cho phiên ${U.esc(res.forSession.split('-').reverse().join('/'))}${res.src ? ` · nguồn ${U.esc(res.src)}` : ''}</span>`) : ''}
        <label class="muted small pk-auto">Tự lọc lại trong phiên <select class="input sm" data-pk-auto>${[[0, 'Tắt'], [3, '3 phút'], [5, '5 phút'], [10, '10 phút'], [15, '15 phút']].map(([v, l]) => `<option value="${v}" ${(UI.autoCfg().on ? UI.autoCfg().min : 0) === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        ${res && res.demo ? '<span class="tag ref">dữ liệu mẫu</span>' : ''}
      </div>${prog}`;
    if (!res || !res.horizons[k]) return head + '<div class="empty">Bấm <b>Lọc lại</b> để Hội đồng Agent chấm cả rổ và lập danh mục đề xuất mua cho T+ và 3 kỳ hạn.<br><small>VN30 + danh mục theo dõi mất khoảng 20–60 giây.</small></div>';
    if (res.demo) return head + '<div class="note"><b class="ref">Đang dùng dữ liệu mẫu</b>: danh mục đề xuất bị khoá (giá không có thật).</div>';
    const byS = Object.fromEntries(res.rows.map((r) => [r.sym, r]));
    // phòng dữ liệu lưu từ bản cũ/lỗi: chỉ giữ mã có trong bảng chấm
    const H0 = res.horizons[k]; const H = { ...H0, picks: H0.picks.filter((p) => p && byS[p.sym] && byS[p.sym].hz[k]), near: (H0.near || []).filter((x) => typeof x === 'string' && byS[x] && byS[x].hz[k]), extra: H0.extra || [] };
    const R = RULES[k]; const hz = hzOf(k);
    const tabs = `<div class="seg pk-tabs">${Object.keys(RULES).filter((x) => res.horizons[x]).map((x) => `<button data-pk-hz="${x}" class="${x === k ? 'on' : ''}" style="${x === k ? `--hc:${hzOf(x).color}` : ''}">${compact ? hzOf(x).abbr : hzOf(x).label} <b>${res.horizons[x].picks.length}</b></button>`).join('')}</div>`;
    const C0 = Setups.cfg(app); const T = RULES.tplus;
    const rules = k === 'tplus' ? `<details class="pk-rules"><summary>${U.icon('filter', 13)} Quy tắc sàng lọc T+ (mã phải đạt tất cả)</summary><ol>
      <li>Robot T+ vừa cho <b>MUA</b> (hôm nay hoặc phiên trước): MACD (12,26,9) trên đường tín hiệu, giá đóng cửa trên MA20, nến tăng, khối lượng ≥ 0,85 lần trung bình 20 phiên</li>
      <li>Hội đồng Agent ngắn hạn không khuyến nghị BÁN</li><li>Thị trường chung không xấu (điểm ≥ ${T.minMarket})</li>
      <li>Thanh khoản bình quân 20 phiên ≥ ${fmtBn(T.minValue)}</li><li>Giá cách MA20 không quá ${T.maxExt}% (không mua đuổi)</li><li>Trong phiên chưa tăng quá ${T.maxDay}% (tránh mua sát trần)</li>
      ${C0.on ? `<li>Không có cảnh báo bán/phân phối trên mã; VN-Index &lt; ${C0.maxMktDist} phiên phân phối/25</li>
      <li><b>Xác suất cao:</b> tín hiệu T+ đã kiểm định có lợi thế trên dữ liệu VN (hơn vào lệnh ngẫu nhiên) và xác suất chạm MT1 trước cắt lỗ ≥ ${Setups.winNeed(C0, 'short')}%; mã từng phản ứng kém với T+ bị loại</li>` : ''}</ol>
      <div class="muted small">Kế hoạch: mua quanh giá hiện tại (±1%), cắt lỗ min(1,5 ATR, 7%), MT1 = 1,5 lần khoảng cắt lỗ, MT2 = 3 lần; hàng về T+2 mới bán được, bán khi có tín hiệu BÁN T+ hoặc giữ quá 15 phiên. Sửa ngưỡng ở <code>js/screener.js</code> (RULES.tplus).</div></details>`
      : `<details class="pk-rules"><summary>${U.icon('filter', 13)} Quy tắc sàng lọc ${hz.label} (mã phải đạt tất cả)</summary><ol>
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
    const pc = (x) => (x.hc.p >= Setups.winNeed(Setups.cfg(app), k === 'tplus' ? 'short' : k) ? 'up' : 'down'); // xanh khi đạt ngưỡng xác suất
    const bt = (x) => (x.bt && x.bt.n ? `${U.num(x.bt.win, 0)}% · ${U.pct(x.bt.exp, 1)}` : '—');
    const list = H.picks.length ? (compact
      ? H.picks.map((p, i) => { const r = byS[p.sym], x = r.hz[k], pl = x.plan; return `
        <div class="pk-card" data-open="${p.sym}">
          <div class="pk-c1"><b>${i + 1}. ${p.sym}</b><span class="pill up">${k === 'tplus' ? `MUA T+ · ${x.ago ? 'phiên trước' : 'hôm nay'}` : `${x.action} ${x.score100}`}</span><span class="${U.cls(r.pct)}">${U.price(r.price, p.sym)} ${U.pct(r.pct)}</span></div>
          <div class="pk-c2"><div>Vùng mua<b>${U.price(pl.buyLow)}–${U.price(pl.buyHigh)}</b></div><div>Cắt lỗ<b class="down">${U.price(pl.stop)}</b></div><div>MT1<b class="up">${U.price(pl.t1)}</b></div></div>
          <div class="pk-c3"><span>Tỷ trọng <b>${U.num(p.w, 1)}%</b> · ${p.shares ? U.num(p.shares, 0) + ' cp' : 'lô lẻ ' + U.num(p.odd, 0) + ' cp'}</span><span class="muted">R:R ${U.num(pl.rr, 1)}${k === 'tplus' && x.rvol ? ` · KL ${U.num(x.rvol, 1)}×` : ''}${x.hc && x.hc.p != null ? ` · XS thắng <b class="${pc(x)}">${U.num(x.hc.p, 0)}%</b> (${U.esc(x.hc.setup || '')})` : ''}${r.fa ? ` · cơ bản <b>${r.fa.grade}</b>` : ''}</span>
          <button class="btn xs primary" data-pk-buy="${p.sym}|${k}">Mua ảo</button></div></div>`; }).join('')
      : `<div class="scroll"><table class="tbl pk"><thead><tr><th>#</th><th>Mã</th><th>Điểm</th><th>Giá</th><th>Vùng mua</th><th>Cắt lỗ</th><th>MT1</th><th>MT2</th><th>R:R</th><th title="Xác suất chạm MT1 trước cắt lỗ của mẫu hình tốt nhất đang có (đo trên dữ liệu VN)">XS thắng</th><th title="Điểm cơ bản theo bộ lọc chuyên gia (A tốt nhất); TH: số tiêu chí CAN SLIM đạt; DH: số tiêu chí Buffett đạt">Cơ bản</th><th>Tỷ trọng</th><th>Số CP*</th><th title="Kiểm định quá khứ của hệ thống trên mã: tỷ lệ thắng · kỳ vọng mỗi lệnh">Lịch sử</th><th></th></tr></thead><tbody>
        ${H.picks.map((p, i) => { const r = byS[p.sym], x = r.hz[k], pl = x.plan; return `<tr data-open="${p.sym}">
          <td>${i + 1}</td><td><b>${p.sym}</b></td><td><span class="pill up">${k === 'tplus' ? `T+ ${x.ago ? 'hôm qua' : 'hôm nay'}${x.rvol ? ` · KL ${U.num(x.rvol, 1)}×` : ''}` : `${x.action === 'MUA MẠNH' ? 'M+' : 'M'} ${x.score100}`}</span></td>
          <td class="${U.cls(r.pct)}">${U.price(r.price, p.sym)}<small> ${U.pct(r.pct)}</small></td><td>${U.price(pl.buyLow)}–${U.price(pl.buyHigh)}</td>
          <td class="down">${U.price(pl.stop)}<small> ${U.pct(pl.stopPct, 1)}</small></td><td class="up">${U.price(pl.t1)}</td><td class="up">${U.price(pl.t2)}</td><td>${U.num(pl.rr, 1)}</td><td>${x.hc && x.hc.p != null ? `<b class="${pc(x)}">${U.num(x.hc.p, 0)}%</b><small> ${U.esc(x.hc.setup || '')}</small>` : '—'}</td><td>${r.fa ? `<b>${r.fa.grade}</b><small> ${k === 'medium' ? 'CS ' + r.fa.cs : k === 'long' ? 'BF ' + r.fa.bf : r.fa.score ?? ''}</small>` : '—'}</td>
          <td><b>${U.num(p.w, 1)}%</b></td><td>${p.shares ? U.num(p.shares, 0) : `<span class="muted" title="Vốn nhỏ so với giá: mua lô lẻ hoặc tăng vốn">lẻ ${U.num(p.odd, 0)}</span>`}</td><td>${bt(x)}</td>
          <td><button class="btn xs primary" data-pk-buy="${p.sym}|${k}">Mua ảo</button></td></tr>`; }).join('')}</tbody></table></div>`)
      : `<div class="empty">${res.tentative ? 'Lúc này' : 'Hôm nay'} không có mã nào đạt đủ quy tắc ${hz.label}.${k === 'tplus' ? ' Mã đang có tín hiệu T+ nhưng chưa đạt nằm ở mục bên dưới (ghi rõ trượt quy tắc nào).' : ''} Giữ tiền cũng là một quyết định — không mua cho bằng được.</div>`;
    const noStats = Setups.cfg(app).on && !U.store.get('setupStats', null);
    let tNote = '';
    if (k === 'tplus' && C0.on) {
      const stt = U.store.get('setupStats', null); const e = stt ? Setups.evidence('tplus', null, stt, C0.minN) : null; const ref = !!U.store.get('picksTplusRef', false);
      const ev = e ? `Kiểm định ${stt.symbols} mã ~10 năm: tín hiệu T+ chạm MT1 trước cắt lỗ <b>${U.num(e.win, 0)}%</b> (${e.n} lần), vào lệnh ngẫu nhiên ${U.num(e.base, 0)}%, lãi TB ${U.pct(e.avg, 2)}/lệnh — ${e.edgeOk && e.win >= Setups.winNeed(C0, 'short') ? 'đạt ngưỡng xác suất cao.' : '<b>chưa có lợi thế so với ngẫu nhiên</b>.'}` : 'Chưa kiểm định tín hiệu T+ (Rà soát → Kiểm định mẫu hình).';
      tNote = `<div class="note">${ev} ${ref ? '<b class="down">Đang ở chế độ T+ tham khảo:</b> danh mục T+ không qua cổng xác suất cao — rủi ro cao, chỉ để tham khảo; Robot ngăn T+ cũng theo chế độ này.' : 'Theo nguyên tắc chỉ khuyến nghị khi xác suất cao, danh mục T+ chỉ có mã khi tín hiệu đạt cổng; các mã đang có tín hiệu T+ xem ở mục <b>Đang có tín hiệu MUA T+ nhưng chưa đạt</b>.'}
        <label class="pk-auto" style="margin-top:6px"><input type="checkbox" data-pk-tref ${ref ? 'checked' : ''}> T+ tham khảo (bỏ qua cổng xác suất cao cho T+)</label></div>`;
    }
    const near = H.near.length ? `<details class="pk-near" ${k === 'tplus' && !H.picks.length ? 'open' : ''}><summary>${k === 'tplus' ? `Đang có tín hiệu MUA T+ nhưng chưa đạt (${H.near.length})` : `Gần đạt (${H.near.length}) — Hội đồng cho MUA nhưng trượt 1–2 quy tắc`}</summary>
      ${H.near.map((s) => { const x = byS[s].hz[k]; return `<div class="pk-nr" data-open="${s}"><b>${s}</b> <span class="pill up">${k === 'tplus' ? 'T+' : x.score100}</span> <span class="down small">${x.checks.filter((c) => !c.ok && !c.na).map((c) => `✗ ${U.esc(c.label)} (${U.esc(c.txt)})`).join(' · ')}</span></div>`; }).join('')}</details>` : '';
    const G = res.regime; const blocked = G && (G.key === 'down' || G.key === 'rally');
    const reg = G ? `<div class="pk-reg ${G.cls}"><div class="pk-reg-h"><b>Thị trường chung: ${U.esc(G.label)}</b><span class="muted small">VN-Index ${U.num(G.close, 2)} · MA50 ${U.num(G.s50, 0)} · MA200 ${U.num(G.s200, 0)} · ${G.dd} ngày phân phối/25 phiên (${U.esc(G.day)})</span></div>
      <div class="small">${U.esc(G.act)}</div>${blocked ? '<div class="muted small">Danh mục trống là do quy tắc bảo vệ vốn theo thị trường chung (chữ "M" của CAN SLIM), không phải lỗi dữ liệu.</div>' : ''}</div>` : '';
    const LD = (res.leaders || []).filter((x) => byS[x.sym] && byS[x.sym].hz.medium);
    const lead = LD.length && !H.picks.length ? `<details class="pk-near pk-lead" open><summary>Cổ phiếu dẫn dắt — danh sách chờ mua (${LD.length})</summary>
      <div class="muted small">Mạnh hơn VN-Index 3 tháng, giá trên MA50 và MA200, cách đỉnh 52 tuần ≤ 25%. Chưa phải điểm mua: chỉ mua khi mã đạt đủ quy tắc${blocked ? ' và thị trường có ngày xác nhận tăng' : ''}.</div>
      ${LD.map((x) => { const r = byS[x.sym], pl = r.hz.medium.plan; const f = r.hz.medium.checks.filter((c) => !c.ok && !c.na).map((c) => c.label); return `<div class="pk-nr" data-open="${x.sym}"><b>${x.sym}</b> <span class="pill up">RS +${U.num(x.rs, 0)}%</span> <span class="small">${U.price(r.price, x.sym)} · cách đỉnh ${U.pct(x.fromHigh, 0)} · vùng mua TH ${U.price(pl.buyLow)}–${U.price(pl.buyHigh)}, cắt lỗ ${U.price(pl.stop)}, MT1 ${U.price(pl.t1)}</span>${f.length ? `<div class="muted small">Còn thiếu: ${U.esc(f.slice(0, 3).join(' · '))}${f.length > 3 ? ` (+${f.length - 3})` : ''}</div>` : ''}</div>`; }).join('')}</details>` : '';
    return `${head}${reg}${tabs}${rules}
      <div class="pk-sum"><span style="color:${hz.color}"><b>${hz.label}</b> ${hz.range}</span><span>${H.picks.length} mã đạt${H.extra.length ? ` (+${H.extra.length} mã đạt nhưng vượt số mã tối đa ${res.risk.maxPositions})` : ''}</span><span>Giữ tiền ${U.num(H.cash, 0)}%</span></div>
      ${noStats ? '<div class="note"><b class="ref">Chưa kiểm định mẫu hình</b>: cổng xác suất cao cần kết quả kiểm định (Rà soát → Kiểm định mẫu hình chuyên gia; app tự chạy khi có dữ liệu thật). Trong lúc chờ, danh mục có thể trống.</div>' : ''}
      ${tNote}${alloc}${list}${lead}${near}
      <div class="note">* Số cổ phiếu tính cho vốn ${U.num(cap / 1e6, 0)} triệu (sửa ở Vốn & rủi ro), rủi ro ${res.risk.riskPct}%/lệnh, tối đa ${res.risk.maxWeight}%/mã, làm tròn lô 100. Mua chia 2–3 lần trong vùng mua, đặt cắt lỗ ngay sau khi khớp. Danh mục là gợi ý tự động từ dữ liệu quá khứ, không phải lời khuyên đầu tư.</div>`;
  };

  UI.run = async (app, { silent } = {}) => {
    if (app.picks && app.picks.running) return;
    const prev = UI.get();
    app.picks = { ...(app.picks || {}), running: true, label: silent ? 'Tự cập nhật theo giá mới' : 'Chuẩn bị', done: 0, total: 0 };
    const redraw = () => app.renderPicks && app.renderPicks();
    redraw();
    try {
      const res = await run({ scope: U.store.get('picksScope', 'VN30W'), app, risk: app.state.risk, onProgress: (label, done, total) => { Object.assign(app.picks, { label, done, total }); if (!silent) redraw(); } });
      app.picks = { ...app.picks, running: false, res };
      if (!silent) U.toast(`Danh mục đề xuất: ${Object.entries(res.horizons).map(([x, h]) => `${hzOf(x).abbr} ${h.picks.length}`).join(' · ')} mã`, 'ok', 3500);
      UI.announce(app, prev, res);
    } catch (e) { console.error(e); app.picks = { ...app.picks, running: false }; if (!silent) U.toast('Lỗi lọc danh mục: ' + e.message, 'err', 5000); }
    redraw();
  };

  // Báo khi có mã MỚI đạt đủ quy tắc trong giờ giao dịch (so với lần lọc trước)
  UI.announce = (app, prev, res) => {
    if (!window.Notify || res.demo || !U.isTradingTime() || !prev || prev.demo) return;
    const byS = Object.fromEntries(res.rows.map((r) => [r.sym, r]));
    for (const [k, H] of Object.entries(res.horizons)) {
      const old = new Set(prev.horizons && prev.horizons[k] ? prev.horizons[k].picks.map((p) => p.sym) : []);
      for (const p of H.picks.filter((x) => !old.has(x.sym)).slice(0, 5)) {
        const x = byS[p.sym].hz[k], pl = x.plan, z = hzOf(k);
        Notify.send(app, { title: `🆕 ${p.sym} vào danh mục ${z.label}`, msg: `${k === 'tplus' ? `Tín hiệu MUA T+ (KL ${U.num(x.rvol || 0, 1)}× TB)` : `${x.action} ${x.score100}/100`} · giá ${U.price(byS[p.sym].price)} · vùng mua ${U.price(pl.buyLow)}–${U.price(pl.buyHigh)}, cắt lỗ ${U.price(pl.stop)}, MT1 ${U.price(pl.t1)}${x.hc && x.hc.p != null ? ` · XS thắng ${U.num(x.hc.p, 0)}%` : ''} · tỷ trọng ${U.num(p.w, 0)}% (tạm tính, chờ xác nhận cuối phiên).`, type: 'ok', kind: 'picks', sym: p.sym, key: `pick|${k}|${p.sym}` });
      }
    }
  };
  // Tự lọc lại: trong giờ giao dịch mỗi `min` phút; ngoài giờ lọc 1 lần khi danh mục đã cũ (sau khi phiên đóng cửa)
  UI.auto = (app) => {
    if (DataAPI.demo || (app.picks && app.picks.running) || document.hidden) return;
    const A = UI.autoCfg(); const res = UI.get(); const now = Date.now();
    if (now - (app._pkAuto || 0) < 50e3) return;
    let due = false;
    if (U.isTradingTime()) due = A.on && (!res || now - res.at >= A.min * 60e3);
    else due = !!res && UI.stale(res) && now - res.at > 30 * 60e3;
    if (!due) return;
    app._pkAuto = now; UI.run(app, { silent: true });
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
  UI.onChange = (app, e) => {
    if (e.target.matches('[data-pk-scope]')) { U.store.set('picksScope', e.target.value); return true; }
    if (e.target.matches('[data-pk-tref]')) { U.store.set('picksTplusRef', !!e.target.checked); U.toast(e.target.checked ? 'T+ tham khảo: bỏ qua cổng xác suất cho T+ — bấm Lọc lại' : 'T+ quay lại chỉ nhận mã qua cổng xác suất cao — bấm Lọc lại', 'ok', 3500); UI.run(app); return true; }
    if (e.target.matches('[data-pk-auto]')) { const v = +e.target.value; U.store.set('picksAuto', v ? { on: true, min: v } : { on: false, min: 5 }); U.toast(v ? `Trong giờ giao dịch app tự lọc lại mỗi ${v} phút và báo khi có mã mới đạt` : 'Đã tắt tự lọc lại', 'ok', 3000); return true; }
    return false;
  };

  window.Screener = { RULES, SCOPES, HZT, hzInfo, check, tplusCheck, tplusPlan, tplusFresh, row, build, run, universe };
  window.PicksUI = UI;
})();
