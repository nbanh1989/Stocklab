/* =====================================================================
 * CƠ BẢN DOANH NGHIỆP & BỘ LỌC CỦA CÁC CHUYÊN GIA
 * ---------------------------------------------------------------------
 * Dữ liệu: chỉ số tài chính VNDirect (data.js → DataAPI.fundamentals): quý gần nhất,
 * 1–3 quý trước, cùng kỳ năm trước, 2 năm trước + định giá hiện tại.
 *
 * Bộ lọc (định lượng hoá từ sách/bài báo gốc, ngưỡng ở bảng RULES — sửa ở đây):
 *  - CAN SLIM (William O'Neil)            → dùng cho TRUNG HẠN
 *  - Mẫu xu hướng (Mark Minervini)        → kỹ thuật, tham khảo cho TRUNG HẠN
 *  - Doanh nghiệp tốt giá hợp lý (Buffett theo R. Hagstrom)
 *  - Nhà đầu tư phòng thủ (Benjamin Graham)
 *  - PEG (Peter Lynch)
 *  - Công thức kỳ diệu (Joel Greenblatt, xấp xỉ)
 *  - F-score (Joseph Piotroski, xấp xỉ từ chỉ số)   → các bộ này dùng cho DÀI HẠN
 *
 * Điều chỉnh cho Việt Nam: dùng LỢI NHUẬN RÒNG thay EPS để đo tăng trưởng vì cổ phiếu thưởng /
 * cổ tức bằng cổ phiếu làm EPS chưa điều chỉnh bị méo; ngân hàng dùng nợ xấu, bao phủ nợ xấu thay
 * cho nợ vay, biên gộp, dòng tiền.
 *
 * Kết hợp: TH chỉ khuyến nghị khi CAN SLIM đạt; DH khi Buffett đạt + ít nhất 1 bộ "giá hợp lý"
 * (Graham / Lynch / Greenblatt) đạt + F-score ≥ 6/9. Sau đó mới xét điểm mua kỹ thuật (Hội đồng
 * Agent, mẫu hình đã kiểm định — setups.js).
 * ===================================================================== */
(function () {
  const TTL = 12 * 3600e3; const MAXKEEP = 60;
  const mem = {}; const pend = {}; const hist = {};
  const KEY = (s) => 'fa_' + s;

  const RULES = {
    canslim: { qGrowth: 0.25, salesGrowth: 0.25, annual3y: 0.25, roe: 0.17, nearHigh: 0.15, rs: 10, ud: 1.0, foreign: 0.05, minPct: 0.7 },
    minervini: { aboveLow: 0.30, nearHigh: 0.25, rs: 5 },
    buffett: { roe: 0.15, de: 0.5, netMargin: 0.10, growth3y: 0.10, npl: 0.02, cover: 1.0, minPct: 0.7 },
    graham: { mcap: 2000e9, cr: 2, growth3y: 0.03, divs: 3, pe: 15, pepb: 22.5, minPct: 0.7 },
    lynch: { peg: 1, gMin: 0.15, gMax: 0.5, de: 0.5, minPct: 0.7 },
    greenblatt: { roic: 0.15, ey: 0.08 },
    piotroski: { min: 6 },
  };
  const STYLES = {
    canslim: { name: 'CAN SLIM', who: "William O'Neil", src: 'How to Make Money in Stocks', hz: 'TH', desc: 'Cổ phiếu tăng trưởng lợi nhuận mạnh, dẫn dắt, thị trường thuận' },
    minervini: { name: 'Mẫu xu hướng', who: 'Mark Minervini', src: 'Trade Like a Stock Market Wizard', hz: 'TH', desc: 'Chỉ mua cổ phiếu đang ở giai đoạn 2 — xu hướng tăng rõ (kỹ thuật)' },
    buffett: { name: 'Doanh nghiệp tốt, giá hợp lý', who: 'Warren Buffett', src: 'theo R. Hagstrom, The Warren Buffett Way', hz: 'DH', desc: 'ROE cao bền vững, ít nợ, lợi nhuận đều và có tiền thật, giá không đắt so với chính nó' },
    graham: { name: 'Nhà đầu tư phòng thủ', who: 'Benjamin Graham', src: 'The Intelligent Investor, chương 14', hz: 'DH', desc: 'Quy mô đủ lớn, tài chính vững, có lãi và trả cổ tức đều, P/E ≤ 15, P/E×P/B ≤ 22,5' },
    lynch: { name: 'Tăng trưởng giá hợp lý (PEG)', who: 'Peter Lynch', src: 'One Up on Wall Street', hz: 'DH', desc: 'P/E không cao hơn tốc độ tăng trưởng (+ cổ tức), tăng trưởng 15–50%/năm, ít nợ' },
    greenblatt: { name: 'Công thức kỳ diệu', who: 'Joel Greenblatt', src: 'The Little Book That Beats the Market', hz: 'DH', desc: 'Sinh lời trên vốn cao và lợi suất lợi nhuận cao (xấp xỉ: ROIC, 1/P/E); không áp dụng cho tài chính' },
    piotroski: { name: 'F-score', who: 'Joseph Piotroski', src: 'Journal of Accounting Research (2000)', hz: 'DH', desc: '9 dấu hiệu tài chính đang cải thiện; ≥ 6/9 là khoẻ' },
  };

  const FA = { RULES, STYLES, ev: {} };

  /* ------------------------------ dữ liệu ------------------------------ */
  FA.peek = (sym) => {
    if (mem[sym]) return mem[sym];
    const c = U.store.get(KEY(sym), null); if (c) mem[sym] = c; return c || null;
  };
  const save = (sym, f) => {
    try {
      U.store.set(KEY(sym), f);
      const idx = (U.store.get('fa_idx', []) || []).filter((x) => x !== sym); idx.unshift(sym);
      idx.slice(MAXKEEP).forEach((s) => U.store.del(KEY(s)));
      U.store.set('fa_idx', idx.slice(0, MAXKEEP));
    } catch (e) { /* bộ nhớ đầy: bỏ qua */ }
  };
  FA.get = async (sym, force) => {
    if (!sym || U.isIndex(sym)) return null;
    const c = FA.peek(sym);
    if (!force && c && Date.now() - c.at < TTL && !(c.demo && !DataAPI.demo)) return c;
    if (pend[sym]) return pend[sym];
    pend[sym] = (async () => {
      try {
        const f = await DataAPI.fundamentals(sym);
        if (f) { mem[sym] = f; if (!f.demo) save(sym, f); }
        return f || c || null;
      } catch (e) { return c || null; } finally { delete pend[sym]; }
    })();
    return pend[sym];
  };
  FA.history = async (sym, d0) => {
    if (hist[sym] && Date.now() - hist[sym].at < TTL) return hist[sym].rows;
    const rows = await DataAPI.faHistory(sym, d0).catch(() => []);
    hist[sym] = { at: Date.now(), rows }; return rows;
  };
  FA.peekHistory = (sym) => (hist[sym] ? hist[sym].rows : null);

  /* --------------------------- phần kỹ thuật --------------------------- */
  function tech(bars, index) {
    if (!bars || bars.length < 60) return null;
    const n = bars.length; const cl = bars.map((b) => b.close); const c = cl[n - 1];
    const w = Math.min(252, n); let hi = -Infinity, lo = Infinity;
    for (let i = n - w; i < n; i++) { hi = Math.max(hi, bars[i].high); lo = Math.min(lo, bars[i].low); }
    const sma = (p) => (n >= p ? TA.sma(cl, p) : null);
    const s50 = sma(50), s150 = sma(150), s200 = sma(200);
    const perf = (a, k) => (a.length > k ? a[a.length - 1] / a[a.length - 1 - k] - 1 : null);
    const wperf = (a) => { const p = [63, 126, 189, 252].map((k) => perf(a, k)); if (p[0] == null) return null; const W = [0.4, 0.2, 0.2, 0.2]; let s = 0, t = 0; p.forEach((v, i) => { if (v != null) { s += W[i] * v; t += W[i]; } }); return s / t; };
    const ic = index && index.length > 70 ? index.map((b) => b.close) : null;
    const ws = wperf(cl), wi = ic ? wperf(ic) : null;
    let up = 0, dn = 0; for (let i = Math.max(1, n - 50); i < n; i++) { if (cl[i] > cl[i - 1]) up += bars[i].volume || 0; else if (cl[i] < cl[i - 1]) dn += bars[i].volume || 0; }
    let mkt = null;
    if (ic && ic.length >= 200) { const k = ic.length - 1; const m50 = TA.sma(ic, 50), m200 = TA.sma(ic, 200); mkt = { up: ic[k] > m200[k] && ic[k] > m50[k], dist: window.Setups ? Setups.marketDist(index) : null }; }
    return { c, hi, lo, s50: s50 && s50[n - 1], s150: s150 && s150[n - 1], s200: s200 && s200[n - 1], s200m: s200 && n > 23 ? s200[n - 23] : null, rs: ws != null && wi != null ? (ws - wi) * 100 : null, ud: dn ? up / dn : null, mkt, full: n >= 200 };
  }

  /* ------------------------------ chấm điểm ------------------------------ */
  const P = (v, d = 0) => (v == null || !isFinite(v) ? '—' : U.num(v * 100, d) + '%');
  const G = (v, d = 0) => (v == null || !isFinite(v) ? '—' : U.pct(v * 100, d));
  const X = (v, d = 1) => (v == null || !isFinite(v) ? '—' : U.num(v, d));
  const nn = (v) => v != null && isFinite(v);
  const cl = (v) => (nn(v) ? U.cls(v) : '');

  function style(id, items) {
    const S = STYLES[id]; const R = RULES[id] || {};
    const app = items.filter((x) => !x.na); const ok = app.filter((x) => x.ok).length;
    const reqOk = items.filter((x) => x.req).every((x) => x.ok);
    const minPct = R.minPct ?? 1;
    const na = !app.length;
    const pass = !na && reqOk && ok / app.length >= minPct - 1e-9;
    return { id, ...S, items, ok, n: app.length, pct: app.length ? ok / app.length : null, pass, na };
  }

  FA.evaluate = (f, ctx = {}) => {
    if (!f || !f.Q) return null;
    const Q = (i, c) => (f.Q[i] && f.Q[i][c] != null && isFinite(f.Q[i][c]) ? f.Q[i][c] : null);
    const Lv = (c) => (f.L && f.L[c] != null && isFinite(f.L[c]) ? f.L[c] : Q(0, c));
    const kind = Q(0, 'BAD_LOANS_RATIO_AQ') != null || Q(0, 'NET_INTEREST_MARGIN_TR_AVG5Q') != null || Q(0, 'LOANS_TO_DEPOSIT_AQ') != null ? 'bank'
      : Q(0, 'GROSS_MARGIN_TR') != null || Q(0, 'CURRENT_RATIO_AQ') != null ? 'corp' : 'fin';
    const corp = kind === 'corp';
    const T = tech(ctx.bars, ctx.index);
    const pe = Lv('PRICE_TO_EARNINGS'), pb = Lv('PRICE_TO_BOOK'), dy = Lv('DIVIDEND_YIELD') || 0;
    const peAvg = Lv('PRICE_TO_EARNINGS_AVG_CR_5Y'), pbAvg = Lv('PRICE_TO_BOOK_AVG_CR_5Y');
    const g0 = Q(0, 'NET_PROFIT_QR_GRYOY'), g1 = Q(1, 'NET_PROFIT_QR_GRYOY');
    const s0 = Q(0, 'NET_SALES_QR_GRYOY'), s1 = Q(1, 'NET_SALES_QR_GRYOY');
    const a3 = Q(0, 'NET_PROFIT_TR_GR3YR'), ttm = Q(0, 'NET_PROFIT_TR_GRYOY');
    const roe = [Q(0, 'ROAE_TR_AVG5Q') ?? Lv('ROAE_TR_AVG5Q'), Q(4, 'ROAE_TR_AVG5Q'), Q(5, 'ROAE_TR_AVG5Q')];
    const npTr = [Q(0, 'NET_PROFIT_TR'), Q(4, 'NET_PROFIT_TR'), Q(5, 'NET_PROFIT_TR')];
    const de = Q(0, 'DEBT_TO_EQUITY_AQ'), cr = Q(0, 'CURRENT_RATIO_AQ'), nm = Q(0, 'NET_MARGIN_TR'), nm4 = Q(4, 'NET_MARGIN_TR');
    const mcap = Lv('MARKETCAP'), roic = Q(0, 'ROIC_TR_AVG5Q'), netCash = Q(0, 'NET_CASH_TO_EQUITY_AQ');
    const it = (t, ok, v, o = {}) => ({ t, ok: !!ok && !o.na, v, req: !!o.req, na: !!o.na });
    const st = {};

    // ---------- CAN SLIM ----------
    {
      const R = RULES.canslim; const fNet = ctx.foreignNet;
      st.canslim = style('canslim', [
        it(`C · LN ròng quý gần nhất tăng ≥ ${P(R.qGrowth)} so cùng kỳ`, nn(g0) && g0 >= R.qGrowth && Q(0, 'NET_PROFIT_QR') > 0, G(g0), { req: true, na: !nn(g0) }),
        it('C · LN quý tăng tốc, hoặc 2 quý liền đạt ngưỡng', nn(g0) && nn(g1) && (g0 > g1 || (g0 >= R.qGrowth && g1 >= R.qGrowth)), `quý trước ${G(g1)}`, { na: !nn(g0) || !nn(g1) }),
        it(`C · Doanh thu quý tăng ≥ ${P(R.salesGrowth)} hoặc đang tăng tốc`, nn(s0) && (s0 >= R.salesGrowth || (s0 > 0.1 && nn(s1) && s0 > s1)), `${G(s0)} · quý trước ${G(s1)}`, { na: !nn(s0) }),
        it(`A · LN tăng bình quân ≥ ${P(R.annual3y)}/năm trong 3 năm, năm gần nhất vẫn tăng`, nn(a3) && a3 >= R.annual3y && nn(ttm) && ttm > 0, `3 năm ${G(a3)}/năm · 4 quý ${G(ttm)}`, { req: true, na: !nn(a3) }),
        it(`A · ROE ≥ ${P(R.roe)}`, nn(roe[0]) && roe[0] >= R.roe, P(roe[0], 1), { na: !nn(roe[0]) }),
        it(`N · Giá cách đỉnh 52 tuần ≤ ${P(R.nearHigh)}`, T && T.c >= T.hi * (1 - R.nearHigh), T ? `cách đỉnh ${U.pct((T.c / T.hi - 1) * 100, 1)}` : '—', { na: !T }),
        it('S · Khối lượng phiên tăng lớn hơn phiên giảm (50 phiên)', T && nn(T.ud) && T.ud >= R.ud, T && nn(T.ud) ? `tỷ lệ ${X(T.ud, 2)}` : '—', { na: !T || !nn(T.ud) }),
        it(`L · Cổ phiếu dẫn dắt: mạnh hơn VN-Index ≥ ${R.rs} điểm`, T && nn(T.rs) && T.rs >= R.rs, T && nn(T.rs) ? `${U.signed(T.rs, 0)} điểm (12 tháng, nặng quý gần)` : '—', { na: !T || !nn(T.rs) }),
        it(`I · Có dòng tiền tổ chức/nước ngoài (sở hữu NN ≥ ${P(R.foreign)} hoặc mua ròng)`, (nn(Lv('FOREIGN_OWNERSHIP')) && Lv('FOREIGN_OWNERSHIP') >= R.foreign) || (nn(fNet) && fNet > 0), `NN sở hữu ${P(Lv('FOREIGN_OWNERSHIP'), 1)}${nn(fNet) ? ` · 30 phiên ${fNet > 0 ? 'mua' : 'bán'} ròng` : ''}`, { na: !nn(Lv('FOREIGN_OWNERSHIP')) && !nn(fNet) }),
        it('M · Thị trường chung xu hướng tăng (VN-Index trên MA50 & MA200, ít phiên phân phối)', T && T.mkt && T.mkt.up && (T.mkt.dist == null || T.mkt.dist < 6), T && T.mkt ? `${T.mkt.up ? 'trên' : 'dưới'} MA · ${T.mkt.dist ?? '—'} phiên phân phối/25` : '—', { na: !T || !T.mkt }),
      ]);
    }
    // ---------- Minervini Trend Template ----------
    {
      const R = RULES.minervini; const ok = T && T.full && T.s200;
      st.minervini = style('minervini', [
        it('Giá trên MA150 và MA200', ok && T.c > T.s150 && T.c > T.s200, ok ? `MA150 ${U.price(T.s150)} · MA200 ${U.price(T.s200)}` : '—', { req: true, na: !ok }),
        it('MA150 trên MA200', ok && T.s150 > T.s200, '', { req: true, na: !ok }),
        it('MA200 đi lên ít nhất 1 tháng', ok && T.s200m && T.s200 > T.s200m, ok && T.s200m ? U.pct((T.s200 / T.s200m - 1) * 100, 1) : '—', { req: true, na: !ok }),
        it('MA50 trên MA150 và MA200', ok && T.s50 > T.s150 && T.s50 > T.s200, '', { req: true, na: !ok }),
        it('Giá trên MA50', ok && T.c > T.s50, ok ? `MA50 ${U.price(T.s50)}` : '—', { req: true, na: !ok }),
        it(`Giá cao hơn đáy 52 tuần ≥ ${P(R.aboveLow)}`, ok && T.c >= T.lo * (1 + R.aboveLow), ok ? `trên đáy ${U.pct((T.c / T.lo - 1) * 100, 0)}` : '—', { req: true, na: !ok }),
        it(`Giá cách đỉnh 52 tuần ≤ ${P(R.nearHigh)}`, ok && T.c >= T.hi * (1 - R.nearHigh), ok ? `cách đỉnh ${U.pct((T.c / T.hi - 1) * 100, 0)}` : '—', { req: true, na: !ok }),
        it('Sức mạnh giá (RS) vượt VN-Index', ok && nn(T.rs) && T.rs >= R.rs, ok && nn(T.rs) ? `${U.signed(T.rs, 0)} điểm` : '—', { req: true, na: !ok || !nn(T.rs) }),
      ]);
    }
    // ---------- Buffett ----------
    {
      const R = RULES.buffett; const bank = kind === 'bank';
      const roeOk = nn(roe[0]) && nn(roe[1]) && roe.every((v) => v == null || v >= R.roe);
      const profitable = npTr.filter(nn).length >= 2 && npTr.every((v) => v == null || v > 0);
      const npl = Q(0, 'BAD_LOANS_RATIO_AQ'), cov = Q(0, 'PROVISION_BAD_LOANS_AQ');
      const items = [
        it(`ROE ≥ ${P(R.roe)} liên tục (hiện tại, 1 và 2 năm trước)`, roeOk, `${P(roe[0])} · ${P(roe[1])} · ${P(roe[2])}`, { req: true, na: !nn(roe[0]) }),
        it(`Lợi nhuận đều: có lãi 3 năm liền, tăng bình quân ≥ ${P(R.growth3y)}/năm`, profitable && nn(a3) && a3 >= R.growth3y, `3 năm ${G(a3)}/năm`, { req: true, na: !nn(a3) }),
      ];
      if (bank) {
        items.push(it(`Nợ xấu ≤ ${P(R.npl)}`, nn(npl) && npl <= R.npl, P(npl, 2), { na: !nn(npl) }));
        items.push(it(`Bao phủ nợ xấu ≥ ${P(R.cover)}`, nn(cov) && cov >= R.cover, P(cov), { na: !nn(cov) }));
        items.push(it('Giá hợp lý: P/B không cao hơn bình quân 5 năm', nn(pb) && nn(pbAvg) && pb <= pbAvg, `P/B ${X(pb, 2)} · TB 5 năm ${X(pbAvg, 2)}`, { na: !nn(pb) || !nn(pbAvg) }));
      } else {
        items.push(it(`Ít nợ: nợ vay/vốn chủ ≤ ${X(R.de, 1)}`, nn(de) && de <= R.de, X(de, 2), { na: !corp || !nn(de) }));
        items.push(it(`Biên lãi ròng ≥ ${P(R.netMargin)} và không giảm quá 3 điểm %`, nn(nm) && nm >= R.netMargin && (!nn(nm4) || nm - nm4 >= -0.03), `${P(nm, 1)} · năm trước ${P(nm4, 1)}`, { na: !nn(nm) }));
        items.push(it('Lợi nhuận có tiền thật: dòng tiền kinh doanh dương 2 năm liền', Q(0, 'POSITIVE_CFO_NUM_CR_2YR') >= 2 && Q(0, 'CFO_TO_SALES_TR') > 0, `CFO/doanh thu ${P(Q(0, 'CFO_TO_SALES_TR'), 1)}`, { na: !corp || Q(0, 'POSITIVE_CFO_NUM_CR_2YR') == null }));
        items.push(it('Giá hợp lý: P/E không cao hơn bình quân 5 năm', nn(pe) && pe > 0 && (nn(peAvg) ? pe <= peAvg : pe <= 15), `P/E ${X(pe)} · TB 5 năm ${X(peAvg)}`, { na: !nn(pe) }));
      }
      st.buffett = style('buffett', items);
    }
    // ---------- Graham ----------
    {
      const R = RULES.graham; const profitable = npTr.filter(nn).length >= 2 && npTr.every((v) => v == null || v > 0);
      const divs = Q(0, 'DIVIDEND_PAYMENT_NUM_CR_3Y');
      st.graham = style('graham', [
        it(`Quy mô đủ lớn: vốn hoá ≥ ${U.num(R.mcap / 1e9, 0)} tỷ`, nn(mcap) && mcap >= R.mcap, mcapTxt(mcap), { na: !nn(mcap) }),
        it(`Tài chính vững: tài sản ngắn hạn ≥ ${R.cr} lần nợ ngắn hạn`, nn(cr) && cr >= R.cr, X(cr, 2), { na: !corp || !nn(cr) }),
        it('Có lãi liên tục 3 năm (Graham: 10 năm)', profitable, npTr.map((v) => (nn(v) ? U.num(v / 1e9, 0) : '—')).join(' · ') + ' tỷ', { na: npTr.filter(nn).length < 2 }),
        it(`Trả cổ tức đều (≥ ${R.divs} lần/3 năm; Graham: 20 năm)`, nn(divs) && divs >= R.divs, nn(divs) ? `${divs} lần` : '—', { na: !nn(divs) }),
        it(`LN tăng ≥ ${P(R.growth3y)}/năm (≈ 1/3 sau 10 năm)`, nn(a3) && a3 >= R.growth3y, `${G(a3)}/năm`, { na: !nn(a3) }),
        it(`P/E ≤ ${R.pe}`, nn(pe) && pe > 0 && pe <= R.pe, X(pe), { req: true, na: !nn(pe) }),
        it(`P/E × P/B ≤ ${X(R.pepb, 1)}`, nn(pe) && nn(pb) && pe > 0 && pe * pb <= R.pepb, nn(pe) && nn(pb) ? X(pe * pb) : '—', { req: true, na: !nn(pe) || !nn(pb) }),
      ]);
    }
    // ---------- Lynch ----------
    {
      const R = RULES.lynch; const g = nn(a3) ? Math.min(a3, R.gMax) : null;
      const peg = nn(pe) && pe > 0 && g != null && g + dy > 0 ? pe / ((g + dy) * 100) : null;
      st.lynch = style('lynch', [
        it(`PEG (P/E ÷ (tăng trưởng + cổ tức)) ≤ ${X(R.peg, 1)}`, nn(peg) && peg <= R.peg, nn(peg) ? `${X(peg, 2)} (P/E ${X(pe)}, tăng ${G(g)}${dy ? `, cổ tức ${P(dy, 1)}` : ''})` : (nn(pe) && pe <= 0 ? 'đang lỗ' : '—'), { req: true, na: !nn(pe) || !nn(a3) }),
        it(`Tăng trưởng LN ${P(R.gMin)}–${P(R.gMax)}/năm (nhanh nhưng bền)`, nn(a3) && a3 >= R.gMin && a3 <= R.gMax, nn(a3) && a3 > R.gMax ? `${G(a3)}/năm — đột biến, khó bền` : `${G(a3)}/năm`, { na: !nn(a3) }),
        it('Lợi nhuận 4 quý gần nhất vẫn tăng', nn(ttm) && ttm > 0, G(ttm), { na: !nn(ttm) }),
        it(`Ít nợ (nợ vay/vốn chủ ≤ ${X(R.de, 1)} hoặc tiền mặt ròng)`, (nn(de) && de <= R.de) || (nn(netCash) && netCash > 0), `${X(de, 2)}${nn(netCash) && netCash > 0 ? ' · có tiền mặt ròng' : ''}`, { na: !corp || (!nn(de) && !nn(netCash)) }),
      ]);
    }
    // ---------- Greenblatt ----------
    {
      const R = RULES.greenblatt; const ey = nn(pe) && pe > 0 ? 1 / pe : null;
      st.greenblatt = style('greenblatt', [
        it(`Sinh lời trên vốn (ROIC) ≥ ${P(R.roic)}`, nn(roic) && roic >= R.roic, P(roic, 1), { req: true, na: !corp || !nn(roic) }),
        it(`Lợi suất lợi nhuận (1/P/E) ≥ ${P(R.ey)}`, nn(ey) && ey >= R.ey, nn(ey) ? `${P(ey, 1)} (P/E ${X(pe)})` : '—', { req: true, na: !corp || !nn(pe) }),
      ]);
    }
    // ---------- Piotroski F-score (xấp xỉ) ----------
    {
      const d = (c) => (Q(0, c) != null && Q(4, c) != null ? Q(0, c) - Q(4, c) : null);
      const at = (i) => (Q(i, 'NET_SALES_TR') != null && Q(i, 'TOTAL_ASSETS_AQ') ? Q(i, 'NET_SALES_TR') / Q(i, 'TOTAL_ASSETS_AQ') : null);
      const roa = Q(0, 'ROAA_TR_AVG5Q'), cfo = Q(0, 'CFO_TO_SALES_TR'), iss = Q(0, 'SHARES_ISSUE_PCT');
      const dAT = at(0) != null && at(4) != null ? at(0) - at(4) : null;
      st.piotroski = style('piotroski', [
        it('ROA dương', nn(roa) && roa > 0, P(roa, 1), { na: !nn(roa) }),
        it('Dòng tiền kinh doanh dương', nn(cfo) && cfo > 0, `CFO/DT ${P(cfo, 1)}`, { na: !corp || !nn(cfo) }),
        it('ROA cải thiện so với năm trước', nn(d('ROAA_TR_AVG5Q')) && d('ROAA_TR_AVG5Q') > 0, nn(d('ROAA_TR_AVG5Q')) ? U.signed(d('ROAA_TR_AVG5Q') * 100, 1) + ' điểm %' : '—', { na: !nn(d('ROAA_TR_AVG5Q')) }),
        it('Dòng tiền lớn hơn lợi nhuận (chất lượng LN)', nn(cfo) && nn(nm) && cfo > nm, `CFO/DT ${P(cfo, 1)} vs biên LN ${P(nm, 1)}`, { na: !corp || !nn(cfo) || !nn(nm) }),
        it('Đòn bẩy giảm (nợ vay/vốn chủ)', nn(d('DEBT_TO_EQUITY_AQ')) && d('DEBT_TO_EQUITY_AQ') <= 0, nn(d('DEBT_TO_EQUITY_AQ')) ? U.signed(d('DEBT_TO_EQUITY_AQ'), 2) : '—', { na: !corp || !nn(d('DEBT_TO_EQUITY_AQ')) }),
        it('Thanh khoản tăng (hệ số thanh toán ngắn hạn)', nn(d('CURRENT_RATIO_AQ')) && d('CURRENT_RATIO_AQ') > 0, nn(d('CURRENT_RATIO_AQ')) ? U.signed(d('CURRENT_RATIO_AQ'), 2) : '—', { na: !corp || !nn(d('CURRENT_RATIO_AQ')) }),
        it('Không phát hành thêm cổ phiếu năm qua', nn(iss) && iss <= 0, nn(iss) ? (iss > 0 ? `tăng vốn ${P(iss, 0)} (gồm cả cổ phiếu thưởng)` : 'không') : '—', { na: !nn(iss) }),
        it('Biên lợi nhuận gộp cải thiện', nn(d('GROSS_MARGIN_TR')) && d('GROSS_MARGIN_TR') > 0, nn(d('GROSS_MARGIN_TR')) ? U.signed(d('GROSS_MARGIN_TR') * 100, 1) + ' điểm %' : '—', { na: !corp || !nn(d('GROSS_MARGIN_TR')) }),
        it('Vòng quay tài sản cải thiện', nn(dAT) && dAT > 0, nn(dAT) ? U.signed(dAT, 2) : '—', { na: !nn(dAT) }),
      ]);
      const p = st.piotroski; p.score9 = p.n ? Math.round((p.ok / p.n) * 9) : null;
      p.pass = p.n >= 4 && p.score9 >= RULES.piotroski.min; p.label = p.n ? `${p.ok}/${p.n}` : '—';
    }

    // ---------- kết hợp theo kỳ hạn ----------
    const valueStyles = ['graham', 'lynch', 'greenblatt'].filter((k) => !st[k].na);
    const th = { pass: st.canslim.pass, why: st.canslim.pass ? `CAN SLIM đạt ${st.canslim.ok}/${st.canslim.n}` : whyNot(st.canslim) };
    const valuePass = valueStyles.filter((k) => st[k].pass);
    const pioOk = st.piotroski.na || st.piotroski.n < 4 || st.piotroski.pass;
    const dh = { pass: st.buffett.pass && valuePass.length >= 1 && pioOk };
    dh.why = dh.pass ? `Buffett ${st.buffett.ok}/${st.buffett.n} · giá hợp lý theo ${valuePass.map((k) => STYLES[k].who.split(' ').pop()).join(', ')} · F-score ${st.piotroski.label}`
      : !st.buffett.pass ? `Chất lượng (Buffett) chưa đạt: ${whyNot(st.buffett)}` : !valuePass.length ? 'Giá chưa hợp lý theo Graham/Lynch/Greenblatt' : `F-score thấp (${st.piotroski.label})`;
    const scored = ['canslim', 'buffett', 'graham', 'lynch', 'greenblatt', 'piotroski'].filter((k) => !st[k].na && st[k].pct != null);
    const score = scored.length ? Math.round((scored.reduce((a, k) => a + st[k].pct, 0) / scored.length) * 100) : null;
    const grade = score == null ? '—' : score >= 75 ? 'A' : score >= 60 ? 'B' : score >= 45 ? 'C' : 'D';
    return {
      sym: f.sym, kind, d0: f.d0, demo: !!f.demo, at: f.at, styles: st, th, dh, score, grade,
      m: { pe, pb, peAvg, pbAvg, dy, mcap, eps: Lv('EPS_TR'), bvps: Lv('BVPS_CR'), ps: Lv('PRICE_TO_SALES'), beta: Lv('BETA'), foreign: Lv('FOREIGN_OWNERSHIP'), freefloat: Lv('FREEFLOAT'), state: Lv('STATE_OWNERSHIP'),
        roe: roe[0], roa: Q(0, 'ROAA_TR_AVG5Q'), roic, g0, s0, a3, ttm, sales3: Q(0, 'NET_SALES_TR_GR3YR'), np: Q(0, 'NET_PROFIT_QR'), npTr: npTr[0], salesTr: Q(0, 'NET_SALES_TR'),
        gm: Q(0, 'GROSS_MARGIN_TR'), nm, de, cr, icov: Q(0, 'INTEREST_COVERAGE_TR'), netCash, cfo: Q(0, 'CFO_TO_SALES_TR'), payout: Q(0, 'DIVIDEND_PAYOUT_TR'), divs: Q(0, 'DIVIDEND_PAYMENT_NUM_CR_3Y'),
        npl: Q(0, 'BAD_LOANS_RATIO_AQ'), cover: Q(0, 'PROVISION_BAD_LOANS_AQ'), nim: Q(0, 'NET_INTEREST_MARGIN_TR_AVG5Q'), ldr: Q(0, 'LOANS_TO_DEPOSIT_AQ'), credit: Q(0, 'CUSTOMER_LOANS_AQ_GRYOY'), epsQ: Q(0, 'EPS_QR_GRYOY') },
    };
  };
  function whyNot(s) { const x = s.items.find((i) => i.req && !i.ok) || s.items.find((i) => !i.ok && !i.na); return x ? x.t.replace(/^[A-Z] · /, '') + (x.v ? ` (${x.v})` : '') : `${s.ok}/${s.n} tiêu chí`; }
  function mcapTxt(v) { return !nn(v) ? '—' : v >= 1e12 ? U.num(v / 1e12, 1) + ' nghìn tỷ' : U.num(v / 1e9, 0) + ' tỷ'; }

  // Điều kiện cơ bản cho 1 kỳ hạn (dùng ở cổng khuyến nghị cuối & danh mục đề xuất)
  // fa === false: bỏ qua (vd. Robot chạy lùi phiên cũ — không dùng số liệu hiện tại cho quá khứ)
  FA.need = (k, fa, C) => {
    if (!C || C.fa === false || (k !== 'medium' && k !== 'long')) return null;
    if (fa === false) return { t: 'Cơ bản doanh nghiệp (bỏ qua khi chạy lùi)', ok: true, na: true, fa: true };
    if (!fa) return { t: 'Cơ bản doanh nghiệp: chưa tải được dữ liệu', ok: false, fa: true };
    if (k === 'medium') return { t: `Cơ bản TH (CAN SLIM): ${fa.th.why}`, ok: fa.th.pass, fa: true };
    return { t: `Cơ bản DH (Buffett + Graham/Lynch/Greenblatt + F-score): ${fa.dh.why}`, ok: fa.dh.pass, fa: true };
  };

  /* ============================== GIAO DIỆN ============================== */
  const UI = {};
  const mcell = (l, v, cls = '') => `<div><span>${l}</span><b class="${cls}">${v}</b></div>`;
  const chip = (s, txt) => `<span class="fa-chip ${s.na ? 'na' : s.pass ? 'ok' : 'no'}" title="${U.esc(s.who + ' — ' + s.desc)}">${U.esc(txt || s.name)} <b>${s.na ? '—' : s.id === 'piotroski' ? s.label : s.ok + '/' + s.n}</b>${s.na ? '' : s.pass ? ' ✓' : ''}</span>`;
  const short = { canslim: 'CAN SLIM', minervini: 'Minervini', buffett: 'Buffett', graham: 'Graham', lynch: 'Lynch PEG', greenblatt: 'Greenblatt', piotroski: 'F-score' };

  UI.card = (app) => {
    const sym = app.state.symbol; if (U.isIndex(sym)) return '';
    const e = app.faEval;
    if (!e) return `<section class="card fa-card"><div class="fa-h"><b>Cơ bản doanh nghiệp</b><span class="muted small">${app.faLoading === false ? 'không có dữ liệu' : 'đang tải…'}</span></div></section>`;
    const m = e.m; const bank = e.kind === 'bank';
    const cells = [
      mcell('P/E', `${X(m.pe)}${nn(m.peAvg) ? `<small> TB5N ${X(m.peAvg)}</small>` : ''}`, nn(m.pe) && nn(m.peAvg) ? (m.pe <= m.peAvg ? 'up' : 'down') : ''),
      mcell('P/B', X(m.pb, 2)), mcell('ROE', P(m.roe, 1), nn(m.roe) ? (m.roe >= 0.15 ? 'up' : m.roe < 0.08 ? 'down' : '') : ''), mcell('Vốn hoá, tỷ', nn(m.mcap) ? U.num(m.mcap / 1e9, 0) : '—'),
      mcell('LN quý', G(m.g0), cl(m.g0)), mcell('LN 3 năm', G(m.a3), cl(m.a3)),
      bank ? mcell('Nợ xấu', P(m.npl, 2), m.npl <= 0.02 ? 'up' : 'down') : mcell('Nợ vay/VCSH', X(m.de, 2), nn(m.de) ? (m.de <= 0.5 ? 'up' : m.de > 1.5 ? 'down' : '') : ''),
      mcell('Cổ tức', P(m.dy, 1)),
    ];
    const s = e.styles;
    return `<section class="card fa-card">
      <div class="fa-h"><b>Cơ bản</b><span class="fa-grade g${e.grade}" title="Điểm cơ bản trung bình các bộ lọc chuyên gia">${e.grade}${e.score != null ? ` · ${e.score}` : ''}</span><span class="muted small">BCTC quý ${qLabel(e.d0)}</span>${e.demo ? '<span class="tag ref">mẫu</span>' : ''}
        <button class="btn xs ghost" data-fa="detail">Chi tiết ›</button></div>
      <div class="fa-grid">${cells.join('')}</div>
      <div class="fa-chips">${['canslim', 'buffett', 'graham', 'lynch', 'greenblatt', 'piotroski'].map((k) => chip(s[k], short[k])).join('')}</div>
      <div class="fa-hz"><span class="${e.th.pass ? 'up' : 'muted'}">${e.th.pass ? '✓' : '✗'} <b>TH</b> ${U.esc(e.th.pass ? 'đạt lọc tăng trưởng (CAN SLIM)' : e.th.why)}</span>
        <span class="${e.dh.pass ? 'up' : 'muted'}">${e.dh.pass ? '✓' : '✗'} <b>DH</b> ${U.esc(e.dh.pass ? 'đạt lọc chất lượng + giá' : e.dh.why)}</span></div>
    </section>`;
  };

  function qLabel(d) { if (!d) return '—'; const m = +d.slice(5, 7); return `${Math.ceil(m / 3)}/${d.slice(2, 4)}`; }
  function bars(rows, key, title) {
    const v = rows.map((r) => r[key]).filter(nn); if (v.length < 2) return '';
    const W = 360, H = 120, pad = 14; const n = rows.length; const bw = (W - 8) / n;
    const mx = Math.max(...v.map(Math.abs), 1); const zero = Math.min(...v) < 0; const base = zero ? H / 2 : H - pad;
    const sc = (x) => (Math.abs(x) / mx) * (zero ? H / 2 - pad : H - pad - 14);
    const g = rows.map((r, i) => {
      const x = r[key]; if (!nn(x)) return '';
      const prev = i >= 4 ? rows[i - 4][key] : null; const yoy = nn(prev) && prev !== 0 ? x / prev - 1 : null;
      const h = sc(x); const y = x >= 0 ? base - h : base; const cls = x < 0 ? 'neg' : yoy != null && yoy < 0 ? 'dn' : 'pos';
      return `<rect class="${cls}" x="${(4 + i * bw + bw * 0.15).toFixed(1)}" y="${y.toFixed(1)}" width="${(bw * 0.7).toFixed(1)}" height="${Math.max(1, h).toFixed(1)}" rx="1.5"><title>${qLabel(r.date)}: ${U.num(x / 1e9, 0)} tỷ${yoy != null ? ` (${U.pct(yoy * 100, 0)} so cùng kỳ)` : ''}</title></rect>
        ${i === n - 1 || i % 2 === 1 ? `<text x="${(4 + i * bw + bw / 2).toFixed(1)}" y="${H - 2}" text-anchor="middle">${qLabel(r.date)}</text>` : ''}`;
    }).join('');
    const last = rows[n - 1][key]; const p4 = n > 4 ? rows[n - 5][key] : null;
    return `<div class="fa-bars"><div class="mini-h">${title} theo quý <small class="muted">quý ${qLabel(rows[n - 1].date)}: <b>${U.num(last / 1e9, 0)} tỷ</b>${nn(p4) && p4 ? ` · ${U.pct((last / p4 - 1) * 100, 0)} so cùng kỳ` : ''}</small></div>
      <svg viewBox="0 0 ${W} ${H}" width="100%" preserveAspectRatio="none">${zero ? `<line x1="0" x2="${W}" y1="${base}" y2="${base}" class="zl"/>` : ''}${g}</svg></div>`;
  }

  UI.detail = (app) => {
    const sym = app.state.symbol;
    if (U.isIndex(sym)) return '<div class="empty">Chỉ số thị trường không có số liệu doanh nghiệp.</div>';
    const e = app.faEval;
    if (!e) return `<div class="empty">${app.faLoading === false ? 'Không lấy được số liệu cơ bản cho mã này.' : 'Đang tải số liệu cơ bản…'}</div>`;
    const m = e.m; const bank = e.kind === 'bank'; const prof = app.faProfile || (app.extra && app.extra.profile); const info = app.info || (app.extra && app.extra.info) || {};
    const rows = FA.peekHistory(sym);
    const kv = (l, v, cls = '') => `<div class="kv"><span>${l}</span><b class="${cls}">${v}</b></div>`;
    const groups = [
      ['Định giá', [kv('P/E (TB 5 năm)', `${X(m.pe)} <small class="muted">(${X(m.peAvg)})</small>`), kv('P/B (TB 5 năm)', `${X(m.pb, 2)} <small class="muted">(${X(m.pbAvg, 2)})</small>`), kv('P/S', X(m.ps, 2)), kv('EPS 4 quý', U.num(m.eps, 0) + ' đ'), kv('BVPS', U.num(m.bvps, 0) + ' đ'), kv('Vốn hoá', mcapTxt(m.mcap)), kv('Beta', X(m.beta, 2))]],
      ['Sinh lời', [kv('ROE', P(m.roe, 1)), kv('ROA', P(m.roa, 1)), bank ? kv('NIM', P(m.nim, 2)) : kv('ROIC', P(m.roic, 1)), bank ? '' : kv('Biên gộp', P(m.gm, 1)), kv('Biên lãi ròng', P(m.nm, 1))]],
      ['Tăng trưởng', [kv('LN ròng quý (cùng kỳ)', G(m.g0), cl(m.g0)), kv('Doanh thu quý (cùng kỳ)', G(m.s0), cl(m.s0)), kv('LN 4 quý (cùng kỳ)', G(m.ttm), cl(m.ttm)), kv('LN bình quân 3 năm', nn(m.a3) ? G(m.a3) + '/năm' : '—', cl(m.a3)), kv('Doanh thu BQ 3 năm', nn(m.sales3) ? G(m.sales3) + '/năm' : '—', cl(m.sales3)), kv('EPS quý (chưa điều chỉnh)', G(m.epsQ), cl(m.epsQ)), bank ? kv('Tăng trưởng tín dụng', G(m.credit)) : '']],
      [bank ? 'An toàn (ngân hàng)' : 'Sức khoẻ tài chính', bank ? [kv('Nợ xấu (NPL)', P(m.npl, 2), m.npl <= 0.02 ? 'up' : 'down'), kv('Bao phủ nợ xấu', P(m.cover, 0)), kv('Cho vay/huy động (LDR)', P(m.ldr, 0))]
        : [kv('Nợ vay/vốn chủ', X(m.de, 2)), kv('Thanh toán ngắn hạn', X(m.cr, 2)), kv('Khả năng trả lãi vay', nn(m.icov) ? X(m.icov, 1) + ' lần' : '—'), kv('Tiền mặt ròng/vốn chủ', P(m.netCash, 0)), kv('CFO/doanh thu', P(m.cfo, 1))]],
      ['Cổ tức & sở hữu', [kv('Tỷ suất cổ tức', P(m.dy, 1)), kv('Tỷ lệ chi trả', P(m.payout, 0)), kv('Số lần trả cổ tức 3 năm', nn(m.divs) ? m.divs : '—'), kv('Sở hữu nước ngoài', P(m.foreign, 1)), kv('Nhà nước sở hữu', P(m.state, 1)), kv('Free float', P(m.freefloat, 0))]],
    ];
    const styleBox = (k) => { const s = e.styles[k]; return `<details class="fa-style ${s.na ? 'na' : s.pass ? 'ok' : 'no'}" ${k === 'canslim' || k === 'buffett' ? 'open' : ''}>
      <summary><span class="fa-sn">${U.esc(s.name)}</span><span class="muted small">${U.esc(s.who)} · ${s.hz}</span><span class="fa-sv">${s.na ? 'không áp dụng' : `${s.id === 'piotroski' ? s.label : s.ok + '/' + s.n}${s.pass ? ' · ĐẠT' : ''}`}</span></summary>
      <div class="muted small">${U.esc(s.desc)} <i>(${U.esc(s.src)})</i></div>
      <ul class="su-ck">${s.items.map((x) => `<li class="${x.na ? 'na' : x.ok ? 'ok' : 'no'}">${x.na ? '–' : x.ok ? '✓' : '✗'} ${x.req ? '<b>★</b> ' : ''}${U.esc(x.t)}${x.v ? ` <small>· ${x.v}</small>` : ''}</li>`).join('')}</ul></details>`; };
    return `<div class="fa-detail">
      <div class="fa-top">
        <div><b class="fa-name">${U.esc((prof && prof.vnName) || info.companyName || sym)}</b>
          <div class="muted small">${U.esc(sym)} · ${U.esc(info.floor || (prof && prof.floor) || '')}${info.listedDate ? ` · niêm yết ${U.esc(info.listedDate.split('-').reverse().join('/'))}` : ''}${prof && prof.employees ? ` · ${U.num(prof.employees, 0)} nhân viên` : ''}${prof && prof.website ? ` · ${U.esc(prof.website.replace(/^https?:\/\//, ''))}` : ''}</div></div>
        <div class="fa-grade big g${e.grade}">${e.grade}<small>${e.score != null ? e.score + '/100' : ''}</small></div>
      </div>
      ${prof && prof.vnSummary ? `<details class="fa-sum"><summary>Giới thiệu doanh nghiệp</summary><div class="small">${U.esc(prof.vnSummary)}</div></details>` : ''}
      <div class="fa-verdict">
        <div class="${e.th.pass ? 'ok' : 'no'}"><b>Trung hạn</b> ${e.th.pass ? '✓ ĐẠT' : '✗ chưa đạt'} — ${U.esc(e.th.why)}</div>
        <div class="${e.dh.pass ? 'ok' : 'no'}"><b>Dài hạn</b> ${e.dh.pass ? '✓ ĐẠT' : '✗ chưa đạt'} — ${U.esc(e.dh.why)}</div>
        <div class="muted small">Đạt lọc cơ bản chỉ là điều kiện cần. Khuyến nghị MUA còn cần điểm mua kỹ thuật: Hội đồng Agent cho MUA và mẫu hình đã kiểm định (khung "Khuyến nghị cuối").</div>
      </div>
      ${rows && rows.length ? `<div class="fa-charts">${bars(rows, 'np', 'Lợi nhuận ròng')}${bars(rows, 'rev', bank ? 'Doanh thu (thu nhập)' : 'Doanh thu thuần')}</div>` : '<div class="muted small">Đang tải biểu đồ lợi nhuận theo quý…</div>'}
      <div class="fa-groups">${groups.map(([t, a]) => `<div class="sub-card"><div class="mini-h">${t}</div>${a.join('')}</div>`).join('')}</div>
      <div class="mini-h" style="margin-top:10px">Bộ lọc của các chuyên gia <small class="muted">(★ = bắt buộc; đạt khi đủ ★ và ≥ 70% tiêu chí)</small></div>
      ${['canslim', 'minervini', 'buffett', 'graham', 'lynch', 'greenblatt', 'piotroski'].map(styleBox).join('')}
      <div class="note">Số liệu: báo cáo tài chính quý ${qLabel(e.d0)} và định giá phiên gần nhất (VNDirect)${e.demo ? ' — <b>đang là dữ liệu mẫu</b>' : ''}. Tăng trưởng đo bằng <b>lợi nhuận ròng</b> thay EPS vì cổ phiếu thưởng làm EPS chưa điều chỉnh bị méo. Ngưỡng là cách định lượng phổ biến các nguyên tắc trong sách gốc, đã chỉnh cho dữ liệu sẵn có ở Việt Nam (vd. Graham yêu cầu 10–20 năm, ở đây chỉ có 3 năm); F-score và Greenblatt là bản xấp xỉ. Không phải khuyến nghị đầu tư.</div>
    </div>`;
  };

  // tải thêm lịch sử lợi nhuận theo quý + giới thiệu doanh nghiệp rồi vẽ lại
  UI.ensureExtra = async (app, redraw) => {
    const sym = app.state.symbol; if (U.isIndex(sym)) return;
    const need = !FA.peekHistory(sym) || (!app.faProfile && !(app.extra && app.extra.profile));
    if (!need) return;
    const d0 = app.faEval && app.faEval.d0;
    const [, prof] = await Promise.all([FA.history(sym, d0), app.extra && app.extra.profile ? null : DataAPI.profile(sym).catch(() => null)]);
    if (app.state.symbol !== sym) return;
    if (prof) app.faProfile = prof;
    redraw && redraw();
  };

  UI.open = (app) => {
    const m = U.modal({ title: `Cơ bản doanh nghiệp · ${app.state.symbol}`, wide: true, footer: null, body: UI.detail(app) });
    UI.ensureExtra(app, () => { if (document.body.contains(m.el)) m.body.innerHTML = UI.detail(app); });
    return m;
  };

  UI.onClick = (app, e) => {
    const b = e.target.closest('[data-fa]'); if (!b) return false;
    if (b.dataset.fa === 'detail') {
      if (app.panels && app.panels.root) { app.panels.tab = 'fa'; U.store.set('panelTabV2', 'fa'); app.panels.render(); app.panels.root.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
      else UI.open(app);
      return true;
    }
    return false;
  };

  window.FA = FA;
  window.FAUI = UI;
})();
