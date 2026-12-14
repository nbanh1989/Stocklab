/* =====================================================================
 * HỘI ĐỒNG AGENT  —  nhiều phương pháp độc lập cùng biểu quyết
 * ---------------------------------------------------------------------
 * Mỗi agent đọc dữ liệu theo 1 trường phái và cho điểm từ −100 (bán mạnh)
 * đến +100 (mua mạnh), kèm lý do. Điểm đồng thuận của từng kỳ hạn là
 * trung bình có trọng số của các agent liên quan (agent "bỏ phiếu trắng"
 * khi thiếu dữ liệu thì không tính).
 *
 *   Ngắn hạn  (1–4 tuần)   : Lướt sóng, Đảo chiều, Dòng tiền, Mẫu hình, Thị trường, Rủi ro
 *   Trung hạn (1–6 tháng)  : Xu hướng, Động lượng, Mẫu hình, Dòng tiền, Thị trường, Rủi ro
 *   Dài hạn   (6–24 tháng) : Xu hướng, Động lượng, Định giá, Thị trường, Rủi ro
 *
 * Từ điểm đồng thuận -> hành động, kế hoạch (vùng mua, cắt lỗ, mục tiêu)
 * và TỶ TRỌNG GỢI Ý theo rủi ro (vốn × % rủi ro ÷ khoảng cách cắt lỗ).
 * Mọi ngưỡng, trọng số nằm ở phần CẤU HÌNH bên dưới để bạn tự chỉnh.
 * Kết quả chỉ để tham khảo, không phải khuyến nghị đầu tư.
 * ===================================================================== */
(function () {
  /* ============================ CẤU HÌNH ============================ */
  // entry/exit: ngưỡng VÀO/RA trên thang −100..100 ; stopAtr: cắt lỗ = bao nhiêu lần ATR ;
  // marketMin: chỉ mua khi điểm agent Thị trường chung ≥ mức này (null = không lọc) ; wset: bộ trọng số
  const HORIZONS = {
    short: {
      key: 'short', label: 'Ngắn hạn', abbr: 'NH', range: '1–4 tuần', color: '#22d3ee',
      weights: { swing: 0.30, reversion: 0.15, flow: 0.20, template: 0.10, market: 0.15, risk: 0.10 },
      entry: 30, exit: -5, stopAtr: 1.5, maxStopPct: 7, t1R: 1.5, t2R: 3, marketMin: null, wset: 'balanced',
    },
    medium: {
      key: 'medium', label: 'Trung hạn', abbr: 'TH', range: '1–6 tháng', color: '#f59e0b',
      weights: { trend: 0.20, momentum: 0.25, template: 0.20, flow: 0.10, market: 0.15, risk: 0.10 },
      entry: 25, exit: -10, stopAtr: 2.5, maxStopPct: 10, t1R: 2, t2R: 3.5, marketMin: null, wset: 'balanced',
    },
    long: {
      key: 'long', label: 'Dài hạn', abbr: 'DH', range: '6–24 tháng', color: '#a78bfa',
      weights: { trend: 0.30, momentum: 0.15, value: 0.30, market: 0.10, risk: 0.15 },
      entry: 20, exit: -20, stopAtr: 3.5, maxStopPct: 18, t1R: 2, t2R: 4, marketMin: null, wset: 'balanced',
    },
  };
  // Bộ trọng số thay thế để bộ tối ưu thử (nhân với trọng số gốc của kỳ hạn rồi chuẩn hoá)
  const WEIGHT_SETS = {
    balanced: { label: 'Cân bằng', mul: {} },
    safe: { label: 'Thận trọng (ưu tiên rủi ro & thị trường)', mul: { risk: 2, market: 2 } },
    trend: { label: 'Ưu tiên xu hướng & động lượng', mul: { trend: 1.6, momentum: 1.6, template: 1.6 } },
    flow: { label: 'Ưu tiên dòng tiền', mul: { flow: 2, swing: 1.3 } },
  };
  // Hành động theo ngưỡng của từng kỳ hạn (thang −100..100):
  //   MUA MẠNH ≥ entry+20 · MUA ≥ entry · THEO DÕI > exit · GIẢM TỶ TRỌNG > exit−25 · còn lại BÁN
  const ACT = {
    strong: { label: 'MUA MẠNH', cls: 'up', f: 1.0 }, buy: { label: 'MUA', cls: 'up', f: 0.7 }, hold: { label: 'THEO DÕI', cls: 'ref', f: 0.25 },
    reduce: { label: 'GIẢM TỶ TRỌNG', cls: 'down', f: 0 }, sell: { label: 'BÁN', cls: 'down', f: 0 },
  };
  const DEFAULT_RISK = { capital: 100e6, riskPct: 1, maxWeight: 20, feePct: 0.15, taxPct: 0.1, minHold: 2, maxPositions: 8 };
  /* ============================ TIỆN ÍCH ============================ */
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const ok = (...xs) => xs.every((x) => x != null && isFinite(x));
  const voteOf = (s) => (s == null ? { label: 'Bỏ phiếu trắng', cls: 'muted' } : s >= 40 ? { label: 'Mua mạnh', cls: 'up' } : s >= 15 ? { label: 'Mua', cls: 'up' }
    : s > -15 ? { label: 'Trung lập', cls: 'ref' } : s > -40 ? { label: 'Bán', cls: 'down' } : { label: 'Bán mạnh', cls: 'down' });

  // Ghép chuỗi theo thời gian (chỉ số VN-Index, P/E...) vào từng nến, lấp chỗ trống bằng giá trị trước
  function alignByTime(bars, series) {
    const out = new Array(bars.length).fill(null); let j = -1;
    for (let i = 0; i < bars.length; i++) {
      while (j + 1 < series.length && series[j + 1].time <= bars[i].time) j++;
      if (j >= 0 && bars[i].time - series[j].time < 45 * 86400) out[i] = series[j].value;
    }
    return out;
  }
  function rollingCount(flags, n) { let s = 0; return flags.map((f, i) => { s += f ? 1 : 0; if (i >= n) s -= flags[i - n] ? 1 : 0; return s; }); }
  // phân vị của x trong cửa sổ trước đó (0..100)
  function pctRank(arr, i, win) {
    const x = arr[i]; if (x == null) return null;
    let below = 0, cnt = 0;
    for (let j = Math.max(0, i - win); j < i; j++) { const y = arr[j]; if (y == null) continue; cnt++; if (y < x) below++; }
    return cnt >= 120 ? (below / cnt) * 100 : null;
  }

  /* ===================== CHUẨN BỊ DỮ LIỆU MỘT LẦN ===================== */
  function context(bars, ex = {}) {
    const c = bars.map((b) => b.close), h = bars.map((b) => b.high), l = bars.map((b) => b.low), o = bars.map((b) => b.open), v = bars.map((b) => b.volume);
    const n = bars.length;
    const X = {
      bars, c, h, l, o, v, n,
      sma10: TA.sma(c, 10), sma20: TA.sma(c, 20), sma50: TA.sma(c, 50), sma150: TA.sma(c, 150), sma200: TA.sma(c, 200), ema20: TA.ema(c, 20),
      rsi14: TA.rsi(c, 14), rsi2: TA.rsi(c, 2), macd: TA.macd(c), stoch: TA.stoch(h, l, c), atr: TA.atr(h, l, c, 14), bb: TA.bollinger(c, 20, 2),
      mfi: TA.mfi(h, l, c, v, 14), obv: TA.obv(c, v), volMa20: TA.sma(v, 20), mcdx: TA.mcdx(c),
      hh20: TA.ref(TA.hhv(h, 20), 1), ll20: TA.ref(TA.llv(l, 20), 1), ll10: TA.llv(l, 10), hh252: TA.hhv(h, Math.min(252, Math.max(20, n - 1))), ll252: TA.llv(l, Math.min(252, Math.max(20, n - 1))),
    };
    X.obvMa20 = TA.sma(X.obv, 20);
    // ngày tích luỹ / phân phối: phiên tăng/giảm với khối lượng trên TB20
    X.accCnt = rollingCount(c.map((x, i) => i > 0 && x > c[i - 1] && v[i] > (X.volMa20[i] || Infinity)), 20);
    X.distCnt = rollingCount(c.map((x, i) => i > 0 && x < c[i - 1] && v[i] > (X.volMa20[i] || Infinity)), 20);
    // trạng thái Robot T+ (đang nắm giữ = 1, đứng ngoài = −1)
    X.tState = new Array(n).fill(0);
    try { let s = 0, k = 0; const ev = Signals.run('tplus', bars, ex.tplus); for (let i = 0; i < n; i++) { while (k < ev.length && ev[k].i === i) { s = ev[k].type === 'buy' ? 1 : -1; k++; } X.tState[i] = s; } } catch (e) { /* bỏ qua */ }
    // thị trường chung (VN-Index)
    if (ex.index && ex.index.length > 60) {
      const ib = ex.index; const ic = ib.map((b) => b.close), iv = ib.map((b) => b.volume);
      const s50 = TA.sma(ic, 50), s200 = TA.sma(ic, 200);
      const dist = rollingCount(ic.map((x, i) => i > 0 && x < ic[i - 1] * 0.998 && iv[i] > iv[i - 1]), 25);
      const ser = (arr) => ib.map((b, i) => ({ time: b.time, value: arr[i] }));
      X.idx = alignByTime(bars, ser(ic)); X.idx50 = alignByTime(bars, ser(s50)); X.idx200 = alignByTime(bars, ser(s200)); X.idxDist = alignByTime(bars, ser(dist));
      X.rs = c.map((x, i) => (X.idx[i] ? x / X.idx[i] : null));
    }
    // định giá
    if (ex.pe && ex.pe.length) X.pe = alignByTime(bars, ex.pe.filter((p) => p.value > 0 && p.value < 200));
    if (ex.pb && ex.pb.length) X.pb = alignByTime(bars, ex.pb.filter((p) => p.value > 0 && p.value < 50));
    X.foreign = ex.foreign || null;
    return X;
  }

  /* ============================ CÁC AGENT ============================ */
  const AGENTS = [
    {
      id: 'trend', name: 'Xu hướng', icon: '📈', school: 'Weinstein (giai đoạn 2) · Faber (MA200)',
      desc: 'Giá so với MA50/150/200 và độ dốc MA200: chỉ nắm giữ khi xu hướng dài hạn đi lên.',
      run(X, i) {
        const c = X.c[i], s50 = X.sma50[i], s150 = X.sma150[i], s200 = X.sma200[i];
        if (!ok(c, s50)) return null;
        const R = []; let s = 0;
        if (ok(s200)) {
          s += c > s200 ? 25 : -25; R.push(c > s200 ? 'Giá trên MA200' : 'Giá dưới MA200');
          const up = ok(X.sma200[i - 20]) && s200 > X.sma200[i - 20];
          s += up ? 20 : -20; R.push(up ? 'MA200 đang dốc lên' : 'MA200 đi ngang/dốc xuống');
          s += s50 > s200 ? 20 : -20; R.push(s50 > s200 ? 'MA50 trên MA200' : 'MA50 dưới MA200');
        }
        s += c > s50 ? 15 : -15; R.push(c > s50 ? 'Giá trên MA50' : 'Giá dưới MA50');
        if (ok(s150, X.sma150[i - 10])) {
          const rising = s150 > X.sma150[i - 10];
          if (c > s150 && rising) { s += 20; R.unshift('Giai đoạn 2 (tăng) theo Weinstein'); }
          else if (c < s150 && !rising) { s -= 20; R.unshift('Giai đoạn 4 (giảm) theo Weinstein'); }
          else R.push(c > s150 ? 'Giai đoạn 1/3: đi ngang, chờ xác nhận' : 'Đang yếu dưới MA150');
        }
        return { s: clamp(s, -100, 100), R };
      },
    },
    {
      id: 'momentum', name: 'Động lượng', icon: '🚀', school: 'Jegadeesh–Titman · George–Hwang (đỉnh 52 tuần)',
      desc: 'Lợi suất 6–12 tháng, độ gần đỉnh 52 tuần và sức mạnh so với VN-Index.',
      run(X, i) {
        if (i < 130) return null;
        const c = X.c; const R = []; let s = 0;
        if (i >= 252) { const r = c[i - 21] / c[i - 252] - 1; s += clamp(r * 100, -35, 35); R.push(`Lợi suất 12 tháng (bỏ tháng gần nhất): ${U.pct(r * 100, 1)}`); }
        const r6 = c[i] / c[i - 126] - 1; s += clamp(r6 * 80, -25, 25); R.push(`Lợi suất 6 tháng: ${U.pct(r6 * 100, 1)}`);
        if (ok(X.hh252[i])) {
          const d = c[i] / X.hh252[i]; s += d >= 0.9 ? 20 : d <= 0.7 ? -20 : ((d - 0.8) / 0.1) * 20;
          R.push(`Cách đỉnh 52 tuần ${U.pct((d - 1) * 100, 1)}`);
        }
        if (X.rs && ok(X.rs[i], X.rs[i - 63])) { const up = X.rs[i] > X.rs[i - 63]; s += up ? 20 : -20; R.push(up ? 'Mạnh hơn VN-Index 3 tháng' : 'Yếu hơn VN-Index 3 tháng'); }
        return { s: clamp(s, -100, 100), R };
      },
    },
    {
      id: 'template', name: 'Mẫu hình tăng trưởng', icon: '🏆', school: 'Minervini Trend Template · O\'Neil (nền giá)',
      desc: '8 tiêu chí xu hướng của cổ phiếu dẫn dắt và điểm phá nền có khối lượng.',
      run(X, i) {
        const c = X.c[i]; if (!ok(X.sma50[i], X.sma150[i], X.sma200[i], X.hh252[i])) return null;
        const t = [
          c > X.sma150[i] && c > X.sma200[i], X.sma150[i] > X.sma200[i], ok(X.sma200[i - 21]) && X.sma200[i] > X.sma200[i - 21],
          X.sma50[i] > X.sma150[i] && X.sma150[i] > X.sma200[i], c > X.sma50[i], c >= X.ll252[i] * 1.3, c >= X.hh252[i] * 0.75,
          X.rs ? ok(X.rs[i], X.rs[i - 63]) && X.rs[i] > X.rs[i - 63] : c > X.c[i - 63],
        ];
        const k = t.filter(Boolean).length; let s = (k - 4) * 18; const R = [`Đạt ${k}/8 tiêu chí xu hướng của cổ phiếu dẫn dắt`];
        const volUp = X.v[i] > 1.5 * (X.volMa20[i] || Infinity);
        if (ok(X.hh20[i]) && c > X.hh20[i]) { s += volUp ? 25 : 12; R.push(volUp ? 'Phá nền 20 phiên kèm khối lượng lớn' : 'Vượt đỉnh 20 phiên (khối lượng chưa xác nhận)'); }
        if (ok(X.ll20[i]) && c < X.ll20[i]) { s -= volUp ? 25 : 12; R.push('Thủng đáy 20 phiên'); }
        return { s: clamp(s, -100, 100), R };
      },
    },
    {
      id: 'swing', name: 'Lướt sóng T+', icon: '⚡', school: 'MACD · EMA20 · Stochastic · Robot T+',
      desc: 'Động lượng ngắn hạn: MACD so với tín hiệu, giá so với EMA20, Stochastic và trạng thái Robot T+.',
      run(X, i) {
        const m = X.macd.macd[i], sg = X.macd.signal[i], hi = X.macd.hist[i], e = X.ema20[i], k = X.stoch.k[i], d = X.stoch.d[i];
        if (!ok(m, sg, e)) return null;
        const R = []; let s = 0;
        s += m > sg ? 25 : -25; R.push(m > sg ? 'MACD trên đường tín hiệu' : 'MACD dưới đường tín hiệu');
        if (ok(hi, X.macd.hist[i - 1])) { const up = hi > X.macd.hist[i - 1]; s += up ? 10 : -10; R.push(up ? 'Histogram MACD tăng' : 'Histogram MACD giảm'); }
        s += X.c[i] > e ? 20 : -20; R.push(X.c[i] > e ? 'Giá trên EMA20' : 'Giá dưới EMA20');
        if (ok(k, d)) { if (k > d && k < 80) { s += 15; R.push('Stochastic cắt lên'); } else if (k < d && k > 20) { s -= 15; R.push('Stochastic cắt xuống'); } else R.push(k >= 80 ? 'Stochastic quá mua' : 'Stochastic quá bán'); }
        if (X.tState[i]) { s += X.tState[i] > 0 ? 20 : -20; R.push(X.tState[i] > 0 ? 'Robot T+ đang nắm giữ' : 'Robot T+ đứng ngoài'); }
        return { s: clamp(s, -100, 100), R };
      },
    },
    {
      id: 'reversion', name: 'Đảo chiều ngắn', icon: '↩️', school: 'RSI(2) Connors · Bollinger · đảo chiều ngắn hạn (Jegadeesh 1990)',
      desc: 'Mua nhịp chỉnh sâu trong xu hướng tăng, chốt lời khi quá mua ngắn hạn.',
      run(X, i) {
        const r2 = X.rsi2[i], s200 = X.sma200[i] ?? X.sma50[i]; if (!ok(r2, s200)) return null;
        const up = X.c[i] > s200; const R = [`RSI(2) = ${U.num(r2, 0)}`]; let s = 0;
        if (up) { if (r2 < 10) { s += 60; R.push('Chỉnh sâu trong xu hướng tăng: vùng mua ngắn hạn'); } else if (r2 < 25) { s += 30; R.push('Chỉnh nhẹ trong xu hướng tăng'); } else if (r2 > 90) { s -= 30; R.push('Quá mua ngắn hạn: cân nhắc chốt bớt'); } }
        else { if (r2 > 90) { s -= 50; R.push('Hồi kỹ thuật trong xu hướng giảm: vùng bán'); } else if (r2 < 5) { s += 10; R.push('Quá bán nhưng xu hướng chính vẫn giảm'); } }
        const u = X.bb.upper[i], lo = X.bb.lower[i];
        if (ok(u, lo)) { const pB = (X.c[i] - lo) / (u - lo); if (pB < 0) { s += up ? 20 : 5; R.push('Giá dưới dải Bollinger dưới'); } else if (pB > 1) { s -= 20; R.push('Giá trên dải Bollinger trên'); } }
        return { s: clamp(s, -100, 100), R };
      },
    },
    {
      id: 'flow', name: 'Dòng tiền', icon: '🌊', school: 'OBV · MFI · ngày tích luỹ/phân phối · MCDX · khối ngoại',
      desc: 'Đo tiền vào/ra qua khối lượng: OBV, MFI, số phiên tăng/giảm có khối lượng lớn, MCDX và khối ngoại.',
      run(X, i) {
        if (!ok(X.obvMa20[i], X.mfi[i])) return null;
        const R = []; let s = 0;
        s += X.obv[i] > X.obvMa20[i] ? 20 : -20; R.push(X.obv[i] > X.obvMa20[i] ? 'OBV trên trung bình 20 phiên' : 'OBV dưới trung bình 20 phiên');
        const mf = X.mfi[i]; if (mf > 85) { s -= 10; R.push(`MFI ${U.num(mf, 0)}: quá nóng`); } else if (mf > 60) { s += 15; R.push(`MFI ${U.num(mf, 0)}: tiền vào`); } else if (mf < 40) { s -= 15; R.push(`MFI ${U.num(mf, 0)}: tiền ra`); }
        const net = X.accCnt[i] - X.distCnt[i]; s += clamp(net * 6, -30, 30); R.push(`20 phiên: ${X.accCnt[i]} phiên tích luỹ, ${X.distCnt[i]} phiên phân phối`);
        const q = TA.mcdxPct(X.mcdx.banker[i], X.mcdx.hot[i]);
        if (X.mcdx.banker[i] != null) { if (q.banker >= 50) { s += 20; R.push(`MCDX: cá mập ${U.num(q.banker, 0)}%`); } else if (q.banker < 5 && q.hot < 25) { s -= 15; R.push('MCDX: gần như không có tiền lớn'); } }
        if (X.foreign && i === X.n - 1) {
          const f10 = X.foreign.slice(0, 10).reduce((a, f) => a + (f.netVal || 0), 0);
          if (f10) { s += f10 > 0 ? 10 : -10; R.push(`Khối ngoại 10 phiên ${f10 > 0 ? 'mua' : 'bán'} ròng ${U.bil(Math.abs(f10))}`); }
        }
        return { s: clamp(s, -100, 100), R };
      },
    },
    {
      id: 'value', name: 'Định giá', icon: '💰', school: 'Fama–French (giá trị) · P/E, P/B so với lịch sử 5 năm',
      desc: 'So P/E và P/B hiện tại với chính lịch sử 5 năm của mã: rẻ tương đối thì cộng điểm, đắt thì trừ.',
      run(X, i) {
        if (!X.pe && !X.pb) return null;
        const pe = X.pe ? pctRank(X.pe, i, 1250) : null, pb = X.pb ? pctRank(X.pb, i, 1250) : null;
        if (pe == null && pb == null) return null;
        const R = []; let s = 0;
        const sc = (p) => (p < 20 ? 40 : p < 40 ? 20 : p > 80 ? -40 : p > 60 ? -20 : 0);
        if (pe != null) { s += sc(pe); R.push(`P/E ${U.num(X.pe[i], 1)} — cao hơn ${U.num(pe, 0)}% số ngày trong 5 năm`); }
        if (pb != null) { s += sc(pb) * (pe != null ? 0.5 : 1); R.push(`P/B ${U.num(X.pb[i], 2)} — cao hơn ${U.num(pb, 0)}% số ngày trong 5 năm`); }
        return { s: clamp(s, -100, 100), R };
      },
    },
    {
      id: 'market', name: 'Thị trường chung', icon: '🌐', school: 'O\'Neil "M" (hướng thị trường) · ngày phân phối',
      desc: 'Xu hướng VN-Index (MA50, MA200) và số ngày phân phối: thị trường xấu thì giảm tỷ trọng mọi mã.',
      run(X, i) {
        if (!X.idx || !ok(X.idx[i], X.idx50[i])) return null;
        const R = []; let s = 0;
        s += X.idx[i] > X.idx50[i] ? 30 : -30; R.push(X.idx[i] > X.idx50[i] ? 'VN-Index trên MA50' : 'VN-Index dưới MA50');
        if (ok(X.idx200[i])) { s += X.idx50[i] > X.idx200[i] ? 30 : -30; R.push(X.idx50[i] > X.idx200[i] ? 'MA50 VN-Index trên MA200' : 'MA50 VN-Index dưới MA200'); s += X.idx[i] > X.idx200[i] ? 20 : -20; }
        const d = X.idxDist[i]; if (d != null) { if (d >= 6) { s -= 25; R.push(`${d} ngày phân phối trong 25 phiên: áp lực bán lớn`); } else R.push(`${d} ngày phân phối trong 25 phiên`); }
        return { s: clamp(s, -100, 100), R };
      },
    },
    {
      id: 'risk', name: 'Quản trị rủi ro', icon: '🛡️', school: 'Biến động (Moreira–Muir) · sụt giảm · độ giãn khỏi MA',
      desc: 'Không dự báo hướng; trừ điểm khi biến động quá cao, giá giãn quá xa MA20 hoặc đang sụt sâu.',
      run(X, i) {
        const a = X.atr[i], c = X.c[i]; if (!ok(a, X.sma20[i])) return null;
        const R = []; let s = 10; const ap = (a / c) * 100;
        if (ap > 5) { s -= 35; R.push(`Biến động rất cao: ATR ${U.num(ap, 1)}%/phiên`); } else if (ap > 3.5) { s -= 15; R.push(`Biến động cao: ATR ${U.num(ap, 1)}%/phiên`); } else R.push(`Biến động vừa phải: ATR ${U.num(ap, 1)}%/phiên`);
        const ext = (c - X.sma20[i]) / a; if (ext > 3) { s -= 30; R.push('Giá giãn > 3 ATR trên MA20: dễ rung lắc, tránh mua đuổi'); } else if (ext > 2) { s -= 15; R.push('Giá giãn khá xa MA20'); }
        if (ok(X.hh252[i])) { const dd = (c / X.hh252[i] - 1) * 100; if (dd < -35) { s -= 25; R.push(`Đang sụt ${U.num(-dd, 0)}% từ đỉnh 52 tuần`); } }
        if (X.v[i] < 50000 && ok(X.volMa20[i]) && X.volMa20[i] < 100000) { s -= 30; R.push('Thanh khoản thấp: khó mua/bán khối lượng lớn'); }
        return { s: clamp(s, -100, 100), R };
      },
    },
  ];

  /* ========================= ĐỒNG THUẬN ========================= */
  // Thông số hiệu lực của 1 kỳ hạn = mặc định + phần đã tối ưu (nếu có)
  function params(k, tuned) {
    const base = HORIZONS[k]; const t = tuned && tuned.horizons && tuned.horizons[k];
    const p = { ...base, ...(t || {}) };
    const mul = (WEIGHT_SETS[p.wset] || WEIGHT_SETS.balanced).mul;
    p.weights = Object.fromEntries(Object.entries(base.weights).map(([id, w]) => [id, w * (mul[id] || 1)]));
    p.isTuned = !!t;
    return p;
  }
  function consensusAt(scores, hp) {
    let sum = 0, w = 0, voters = 0, agree = 0;
    for (const [id, wt] of Object.entries(hp.weights)) { const s = scores[id]; if (s == null) continue; sum += s * wt; w += wt; voters++; }
    if (!w) return null;
    const S = sum / w;
    for (const id of Object.keys(hp.weights)) { const s = scores[id]; if (s == null) continue; if ((S >= 0 && s > 10) || (S < 0 && s < -10)) agree++; }
    return { S, voters, agree };
  }
  // Chuỗi điểm đồng thuận theo thời gian từ chuỗi điểm từng agent (NaN = thiếu dữ liệu)
  function consensusSeries(A, weights, n, start) {
    const out = new Float64Array(n).fill(NaN); const ids = Object.keys(weights).filter((id) => A[id]);
    for (let i = start; i < n; i++) {
      let s = 0, w = 0;
      for (const id of ids) { const v = A[id][i]; if (v === v) { s += v * weights[id]; w += weights[id]; } }
      if (w) out[i] = s / w;
    }
    return out;
  }
  function actionFor(hp, S, mS) {
    let a = S >= hp.entry + 20 ? ACT.strong : S >= hp.entry ? ACT.buy : S > hp.exit ? ACT.hold : S > hp.exit - 25 ? ACT.reduce : ACT.sell;
    if ((a === ACT.strong || a === ACT.buy) && hp.marketMin != null && mS != null && mS < hp.marketMin) a = { ...ACT.hold, why: 'Thị trường chung chưa đạt điều kiện mua (bộ lọc đã tối ưu)' };
    return a;
  }
  /* ===================== KẾ HOẠCH & TỶ TRỌNG ===================== */
  const tick = (p, isIdx) => (isIdx ? Math.round(p * 100) / 100 : p < 10000 ? Math.round(p / 10) * 10 : p < 50000 ? Math.round(p / 50) * 50 : Math.round(p / 100) * 100);

  function plan(X, hz, buy, ex) {
    const i = X.n - 1, c = X.c[i], a = X.atr[i] || c * 0.02, isIdx = ex.isIndex;
    let lo, hi, note;
    const below = (x) => ok(x) && x < c;
    if (hz.key === 'short') {
      const sup = below(X.ema20[i]) ? X.ema20[i] : c - 0.5 * a;
      if (buy) { lo = Math.max(sup, c - a); hi = c + 0.2 * a; note = 'Mua quanh giá hiện tại hoặc nhịp chỉnh về EMA20'; }
      else { lo = sup - 0.3 * a; hi = sup + 0.3 * a; note = 'Chờ giá chỉnh về vùng hỗ trợ EMA20 và tín hiệu đảo chiều'; }
    } else if (hz.key === 'medium') {
      const sup = below(X.sma20[i]) ? X.sma20[i] : below(X.sma50[i]) ? X.sma50[i] : c - a;
      const pivot = X.hh20[i];
      if (buy && ok(pivot) && c >= pivot) { lo = pivot; hi = pivot * 1.05; note = 'Điểm phá nền: mua trong 5% trên đỉnh nền, không mua đuổi xa hơn'; }
      else if (buy) { lo = Math.max(sup, c - 1.5 * a); hi = c; note = 'Giải ngân khi giá giữ trên MA20/MA50'; }
      else { lo = sup - 0.3 * a; hi = sup + 0.5 * a; note = 'Chờ điểm mua: giá về MA20/MA50 giữ vững hoặc phá nền mới'; }
    } else {
      const s200 = X.sma200[i] ?? X.sma50[i];
      if (buy) { lo = below(s200) ? Math.max(s200, c - 3 * a) : c - 2 * a; hi = c; note = 'Tích luỹ dần, ưu tiên các nhịp chỉnh về MA200'; }
      else { lo = (ok(s200) ? Math.min(s200, c) : c) - a; hi = lo + 1.5 * a; note = 'Chưa nên tích luỹ: chờ xu hướng dài hạn xác nhận lại hoặc giá về vùng rẻ'; }
    }
    lo = tick(Math.min(lo, hi), isIdx); hi = tick(Math.max(lo, hi), isIdx);
    const entry = (lo + hi) / 2;
    // cắt lỗ: theo ATR và đáy gần nhất, giới hạn % tối đa
    let stop = entry - hz.stopAtr * a;
    if (hz.key === 'short' && ok(X.ll10[i])) stop = Math.max(stop, Math.min(X.ll10[i] - 0.1 * a, entry - 0.8 * a));
    if (hz.key === 'medium' && ok(X.sma50[i]) && X.sma50[i] < entry) stop = Math.max(stop, Math.min(X.sma50[i] - a, entry - a));
    if (hz.key === 'long' && ok(X.sma200[i]) && X.sma200[i] < entry) stop = Math.max(stop, Math.min(X.sma200[i] * 0.95, entry - 2 * a));
    stop = Math.max(stop, entry * (1 - hz.maxStopPct / 100));
    stop = tick(Math.min(stop, lo - (isIdx ? 0.01 : 10)), isIdx);
    const R = entry - stop;
    let t1 = entry + hz.t1R * R, t2 = entry + hz.t2R * R;
    // kháng cự gần: nếu nằm giữa giá vào và MT1 thì MT1 = kháng cự (thận trọng)
    try {
      const res = TA.levels(X.bars, { lookback: 300, tolPct: 1.5 }).filter((q) => q.price > entry * 1.02 && q.price < t1).sort((p, q) => p.price - q.price)[0];
      if (res && res.price - entry > R) t1 = res.price;
    } catch (e) { /* bỏ qua */ }
    if (hz.key === 'long' && X.pe && ok(X.pe[i])) {
      const v = X.pe.slice(-1250).filter((x) => x != null); const mean = v.reduce((p, x) => p + x, 0) / (v.length || 1);
      if (mean > X.pe[i]) t2 = Math.max(t2, c * (mean / X.pe[i]));
    }
    t1 = tick(t1, isIdx); t2 = tick(Math.max(t2, t1 + R * 0.5), isIdx);
    return { buyLow: lo, buyHigh: hi, entry, stop, t1, t2, rr: (t1 - entry) / R, rr2: (t2 - entry) / R, stopPct: (stop / entry - 1) * 100, t1Pct: (t1 / entry - 1) * 100, t2Pct: (t2 / entry - 1) * 100, note };
  }

  // Tỷ trọng theo rủi ro: số CP = vốn × %rủi ro ÷ (giá vào − cắt lỗ), giới hạn tỷ trọng tối đa,
  // nhân hệ số theo mức đồng thuận và theo thị trường chung; làm tròn lô 100 CP.
  function sizing(pl, act, marketS, risk, fitF = 1) {
    const C = risk.capital, perShare = pl.entry - pl.stop;
    if (!(perShare > 0)) return null;
    const mF = marketS == null ? 0.75 : marketS >= 30 ? 1 : marketS >= 0 ? 0.75 : marketS >= -30 ? 0.5 : 0.25;
    const rawShares = (C * risk.riskPct / 100) / perShare;
    const rawWeight = (rawShares * pl.entry) / C * 100;
    const capped = Math.min(rawWeight, risk.maxWeight);
    const weight = capped * act.f * mF * fitF; // fitF = 0,5 nếu mã này lịch sử kém với hệ thống
    const oddShares = Math.floor((C * weight / 100) / pl.entry); // nếu mua lô lẻ
    const shares = Math.floor(oddShares / 100) * 100;
    const value = shares * pl.entry;
    const t = [0.5, 0.3, 0.2].map((p) => Math.floor(shares * p / 100) * 100); t[0] += shares - t[0] - t[1] - t[2];
    return {
      weight: shares ? (value / C) * 100 : 0, shares, oddShares, value, riskVND: shares * perShare, mF, aF: act.f, fitF, rawWeight,
      tranches: shares ? [
        { label: 'Lần 1 — thăm dò', shares: t[0], cond: `trong vùng mua ${U.price(pl.buyLow)}–${U.price(pl.buyHigh)}` },
        { label: 'Lần 2 — xác nhận', shares: t[1], cond: `khi giá vượt ${U.price(pl.entry + 0.5 * (pl.entry - pl.stop))} và giữ trên EMA20` },
        { label: 'Lần 3 — gia tăng', shares: t[2], cond: `khi lần 1 đã lãi và giá tạo đỉnh mới trên ${U.price(pl.buyHigh)}` },
      ].filter((x) => x.shares > 0) : [],
    };
  }

  /* ===== MÔ PHỎNG GIAO DỊCH THEO ĐIỂM ĐỒNG THUẬN (phí, thuế, T+2, khớp giá mở cửa phiên sau) ===== */
  function simulate(X, S, hp, risk, from, to, mkt) {
    const fee = risk.feePct / 100, tax = risk.taxPct / 100, minHold = risk.minHold;
    const o = X.o, h = X.h, l = X.l, c = X.c, atr = X.atr;
    const trades = [], ev = []; let pos = null, wantIn = false, wantOut = false, inBars = 0;
    const end = Math.min(to, X.n), beg = Math.max(from, 1);
    const exit = (i, px, why) => {
      const ret = ((px * (1 - fee - tax)) / (pos.px * (1 + fee)) - 1) * 100;
      trades.push({ in: pos.i, out: i, ret, bars: i - pos.i, stop: why === 'stop', r0: pos.r0, mfeR: pos.mfe / (pos.px - pos.stop0 || 1), hitT1: pos.hitT1 });
      ev.push({ i, type: 'sell', label: (why === 'stop' ? 'CẮT LỖ ' : 'BÁN ') + hp.abbr }); pos = null;
    };
    for (let i = beg; i < end; i++) {
      if (wantIn && !pos) {
        const px = o[i] || c[i - 1], a = atr[i - 1] || px * 0.02;
        const stop = Math.max(px - hp.stopAtr * a, px * (1 - hp.maxStopPct / 100));
        pos = { i, px, stop, stop0: stop, r0: ((px - stop) / px) * 100, mfe: 0, hitT1: false, t1: px + hp.t1R * (px - stop) };
        ev.push({ i, type: 'buy', label: 'MUA ' + hp.abbr });
      }
      wantIn = false;
      if (pos && wantOut && i - pos.i >= minHold) { exit(i, o[i] || c[i - 1], 'signal'); wantOut = false; }
      const s = S[i], p = S[i - 1];
      if (pos) {
        inBars++;
        if (l[i] <= pos.stop && i - pos.i >= minHold) { exit(i, Math.min(pos.stop, o[i]), 'stop'); wantOut = false; continue; }
        pos.mfe = Math.max(pos.mfe, h[i] - pos.px);
        if (!pos.hitT1 && h[i] >= pos.t1) pos.hitT1 = true; // chạm MT1 trước khi bị cắt lỗ
        if (s === s && s <= hp.exit) wantOut = true;
        if (atr[i]) pos.stop = Math.max(pos.stop, c[i] - hp.stopAtr * atr[i]); // dời cắt lỗ theo giá
      } else if (s === s && p === p && s >= hp.entry && p < hp.entry && i < end - 1) {
        if (hp.marketMin == null || !mkt || !(mkt[i] === mkt[i]) || mkt[i] >= hp.marketMin) wantIn = true;
      }
    }
    const open = pos ? { in: pos.i, ret: ((c[end - 1] * (1 - fee - tax)) / (pos.px * (1 + fee)) - 1) * 100, stop: pos.stop } : null;
    return { trades, events: ev, open, inBars, span: end - beg };
  }

  // Thống kê thắng/thua. Xác suất thắng kèm khoảng tin cậy 95% (Wilson) để thấy độ chắc chắn theo số lệnh.
  function stats(trades) {
    const n = trades.length; if (!n) return { n: 0, win: null, exp: null, pf: null };
    const rets = trades.map((t) => t.ret); const wins = rets.filter((r) => r > 0), losses = rets.filter((r) => r <= 0);
    const mean = rets.reduce((a, b) => a + b, 0) / n;
    const sd = Math.sqrt(rets.reduce((a, r) => a + (r - mean) ** 2, 0) / Math.max(1, n - 1));
    const p = wins.length / n, z = 1.96, den = 1 + (z * z) / n, cen = (p + (z * z) / (2 * n)) / den;
    const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / den;
    let eq = 1, peak = 1, mdd = 0; for (const r of rets) { eq *= 1 + r / 100; peak = Math.max(peak, eq); mdd = Math.min(mdd, eq / peak - 1); }
    const gp = wins.reduce((a, b) => a + b, 0), gl = -losses.reduce((a, b) => a + b, 0);
    return {
      n, win: p * 100, winLo: Math.max(0, cen - half) * 100, winHi: Math.min(1, cen + half) * 100,
      avgWin: wins.length ? gp / wins.length : 0, avgLoss: losses.length ? -gl / losses.length : 0, exp: mean, sd,
      pf: gl > 0 ? gp / gl : gp > 0 ? 99 : 0, mdd: mdd * 100, total: (eq - 1) * 100,
      pT1: (trades.filter((t) => t.hitT1).length / n) * 100, stopRate: (trades.filter((t) => t.stop).length / n) * 100,
      avgBars: trades.reduce((a, t) => a + t.bars, 0) / n,
    };
  }
  // Điểm mục tiêu khi tối ưu: kỳ vọng/độ lệch × √số lệnh (giống SQN), bắt buộc đủ lệnh và hệ số lãi > 1
  const objective = (st, minN) => (st && st.n >= minN && st.pf > 1 ? (st.exp / (st.sd || 1)) * Math.sqrt(Math.min(st.n, 300)) : -Infinity);

  function backtest(X, S, hp, risk, start, mkt) {
    const sim = simulate(X, S, hp, risk, start, X.n, mkt); const st = stats(sim.trades);
    return {
      ...st, events: sim.events, trades: sim.trades, open: sim.open,
      count: st.n, winRate: st.win, avg: st.exp, exposure: sim.span ? (sim.inBars / sim.span) * 100 : 0, years: sim.span / 250,
      buyHold: ((X.c[X.n - 1] / X.c[Math.max(start, 1)]) - 1) * 100,
    };
  }

  /* ============================ HÀM CHÍNH ============================ */
  // bars: nến NGÀY; ex: { index, pe, pb, foreign, risk, light, isIndex, tuned, symbol, keepRaw }
  function decide(bars, ex = {}) {
    if (!bars || bars.length < 60) return null;
    const risk = { ...DEFAULT_RISK, ...(ex.risk || {}) };
    const tuned = ex.tuned || null;
    const P = Object.fromEntries(Object.keys(HORIZONS).map((k) => [k, params(k, tuned)]));
    const X = context(bars, ex);
    const n = X.n, last = n - 1;
    const now = {}; for (const ag of AGENTS) { let r = null; try { r = ag.run(X, last); } catch (e) { r = null; } now[ag.id] = r; }
    const scoresNow = Object.fromEntries(Object.entries(now).map(([k, v]) => [k, v ? v.s : null]));
    const agents = AGENTS.map((ag) => ({ id: ag.id, name: ag.name, icon: ag.icon, school: ag.school, desc: ag.desc, score: scoresNow[ag.id], vote: voteOf(scoresNow[ag.id]), reasons: now[ag.id] ? now[ag.id].R : ['Không đủ dữ liệu'] }));
    // chuỗi điểm từng agent theo thời gian (để vẽ điểm mua/bán, kiểm định và tối ưu)
    let A = null; const start = Math.max(200, n - 2500);
    if (!ex.light) {
      A = Object.fromEntries(AGENTS.map((ag) => [ag.id, new Float64Array(n).fill(NaN)]));
      for (let i = start; i < n; i++) for (const ag of AGENTS) { let r = null; try { r = ag.run(X, i); } catch (e) { /* */ } if (r) A[ag.id][i] = r.s; }
    }
    const horizons = {};
    for (const [k, hp] of Object.entries(P)) {
      const cs = consensusAt(scoresNow, hp); if (!cs) continue;
      const act = actionFor(hp, cs.S, scoresNow.market);
      const buy = act === ACT.strong || act === ACT.buy;
      const pl = plan(X, hp, buy, ex);
      const fit = tuned && tuned.fit && ex.symbol && tuned.fit[ex.symbol] ? tuned.fit[ex.symbol][k] : null;
      const fitBad = !!(fit && fit.n >= 8 && fit.exp < 0);
      let series = null, bt = null;
      if (A) { series = consensusSeries(A, hp.weights, n, start); bt = backtest(X, series, hp, risk, start, A.market); }
      horizons[k] = {
        ...hp, score: cs.S, score100: Math.round((cs.S + 100) / 2), agree: cs.agree, voters: cs.voters, action: act.label, cls: act.cls, why: act.why || null,
        plan: pl, size: sizing(pl, act, scoresNow.market, risk, fitBad ? 0.5 : 1), bt, fit, fitBad,
        series: series ? Array.from(series, (v) => (v === v ? v : null)) : null,
      };
    }
    if (!Object.keys(horizons).length) return null;
    const best = Object.values(horizons).filter((h) => h.plan.rr >= 1.2 && !h.fitBad).sort((a, b) => b.score - a.score)[0] || Object.values(horizons)[0];
    return {
      time: bars[last].time, price: X.c[last], atr: X.atr[last], agents, horizons, best: best && best.key,
      market: { score: scoresNow.market, vote: voteOf(scoresNow.market) }, risk,
      tuned: tuned ? { date: tuned.date, effectiveFrom: tuned.effectiveFrom, scope: tuned.scope } : null,
      raw: ex.keepRaw ? { X, A, start } : undefined,
    };
  }

  window.Agents = { HORIZONS, WEIGHT_SETS, ACT, DEFAULT_RISK, list: AGENTS, decide, voteOf, params, consensusSeries, simulate, stats, objective };
})();
