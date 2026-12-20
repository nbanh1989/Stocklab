/* =====================================================================
 * MẪU HÌNH & CHỈ BÁO CỦA CÁC CHUYÊN GIA — PHÁT HIỆN SỚM + KIỂM ĐỊNH + CỔNG XÁC SUẤT CAO
 * ---------------------------------------------------------------------
 * 1) Phát hiện (chỉ dùng dữ liệu đến phiên đang xét, không nhìn trước):
 *    MUA sớm: Pocket pivot (Morales & Kacher), Phá nền có khối lượng (O'Neil),
 *      VCP – co hẹp biến động (Minervini), Điều chỉnh về EMA21 trong xu hướng tăng (Minervini/Weinstein),
 *      RSI(2) quá bán trên MA200 (Connors), Squeeze bung (John Carter), Spring (Wyckoff),
 *      Đường RS lập đỉnh trước giá (IBD), Đỉnh 52 tuần (George & Hwang), Bắt đầu giai đoạn 2 (Weinstein),
 *      Giao cắt vàng MA50/MA200, Robot T+ (MACD & SMA20, RVOL ≥ 0,85).
 *    BÁN / PHÂN PHỐI: Phiên phân phối dồn dập (O'Neil), Churning – khối lượng lớn giá không đi (Wyckoff/O'Neil),
 *      Climax – tăng nóng kiệt sức (O'Neil), Thủng MA50 với khối lượng lớn (O'Neil), Upthrust (Wyckoff),
 *      Phân kỳ OBV, Phá nền thất bại (O'Neil), Giao cắt tử thần, Tín hiệu bán T+.
 * 2) Kiểm định trên dữ liệu Việt Nam (tab Rà soát): mỗi tín hiệu MUA vào ở giá mở cửa phiên sau, cắt lỗ/mục tiêu
 *    giống kế hoạch của kỳ hạn, chỉ bán từ T+2, trừ phí thuế. Thắng = chạm MT1 trước cắt lỗ.
 *    So với "vào lệnh ngẫu nhiên" (tỷ lệ nền) để biết mẫu hình có lợi thế thật hay không.
 *    Tín hiệu BÁN/PHÂN PHỐI: "đúng" = giá giảm 1R trước khi tăng 1R.
 * 3) Cổng xác suất cao: chỉ ra "MUA – XÁC SUẤT CAO" khi Hội đồng cho MUA với đồng thuận cao, có ít nhất 1 mẫu hình
 *    MUA còn mới đã được kiểm định có lợi thế, xác suất thắng đạt ngưỡng, không có cảnh báo phân phối,
 *    và thị trường chung không bị phân phối dồn dập.
 * Mẫu hình của chuyên gia là quy tắc thực hành; app tự đo hiệu quả của từng mẫu trên dữ liệu VN, mẫu nào không
 * có lợi thế thì không được dùng để khuyến nghị.
 * ===================================================================== */
(function () {
  const HZ = {
    short: { stopAtr: 1.5, maxStop: 7, R: 1.5, H: 15, label: 'NH' },
    medium: { stopAtr: 2.5, maxStop: 10, R: 2, H: 60, label: 'TH' },
    long: { stopAtr: 3.5, maxStop: 18, R: 2, H: 150, label: 'DH' },
  };
  // minWin = 0: tự động = điểm hoà vốn của tỷ lệ lời/lỗ + 10 điểm % (NH mục tiêu 1,5R → 50%; TH/DH 2R → 43%)
  const CFG_DEF = { on: true, minWin: 0, minAgree: 66, minN: 30, recent: 3, maxMktDist: 6, needSetup: true, fa: true };
  const winNeed = (C, k) => (C.minWin > 0 ? C.minWin : Math.round(100 / (1 + HZ[k].R) + 10));
  const iso = (t) => new Date(t * 1000).toISOString().slice(0, 10);

  /* --------------------- chuẩn bị chuỗi chỉ báo --------------------- */
  function prep(bars, index) {
    const n = bars.length;
    const o = bars.map((b) => b.open), h = bars.map((b) => b.high), l = bars.map((b) => b.low), c = bars.map((b) => b.close), v = bars.map((b) => b.volume);
    const X = { n, o, h, l, c, v, t: bars.map((b) => b.time) };
    X.s10 = TA.sma(c, 10); X.s20 = TA.sma(c, 20); X.s50 = TA.sma(c, 50); X.s150 = TA.sma(c, 150); X.s200 = TA.sma(c, 200);
    X.e20 = TA.ema(c, 20); X.e21 = TA.ema(c, 21);
    X.atr = TA.atr(h, l, c, 14); X.rsi2 = TA.rsi(c, 2);
    X.va20 = TA.sma(v, 20); X.va50 = TA.sma(v, 50);
    X.hh10 = TA.hhv(h, 10); X.hh20 = TA.hhv(h, 20); X.hh30 = TA.hhv(h, 30); X.ll20 = TA.llv(l, 20); X.ll30 = TA.llv(l, 30); X.ll15 = TA.llv(l, 15);
    X.hi250 = TA.hhv(h, 250); X.lo250 = TA.llv(l, 250);
    const bb = TA.bollinger(c, 20, 2); X.bbU = bb.upper; X.bbL = bb.lower;
    X.obv = TA.obv(c, v); X.obvHH20 = TA.hhv(X.obv, 20); X.cHH20 = TA.hhv(c, 20);
    // chỉ số thị trường căn theo ngày: VN-Index trên/dưới MA200, đường RS
    X.mkt = new Array(n).fill(null); X.rs = new Array(n).fill(null);
    if (index && index.length > 210) {
      const ic = index.map((b) => b.close); const im = TA.sma(ic, 200); const map = new Map(index.map((b, k) => [iso(b.time), k]));
      for (let i = 0; i < n; i++) { const k = map.get(iso(X.t[i])); if (k != null) { X.mkt[i] = im[k] != null ? (ic[k] >= im[k] ? 1 : 0) : null; X.rs[i] = c[i] / ic[k]; } }
      for (let i = 1; i < n; i++) if (X.rs[i] == null) X.rs[i] = X.rs[i - 1];
      X.rsHH = TA.hhv(X.rs.map((x) => (x == null ? -Infinity : x)), 250);
    }
    return X;
  }
  const ok = (...a) => a.every((x) => x != null && isFinite(x));
  const upHalf = (X, i) => X.h[i] > X.l[i] && (X.c[i] - X.l[i]) / (X.h[i] - X.l[i]) >= 0.5;
  const loHalf = (X, i) => X.h[i] > X.l[i] && (X.c[i] - X.l[i]) / (X.h[i] - X.l[i]) < 0.5;
  const trend2 = (X, i) => ok(X.s50[i], X.s150[i], X.s200[i], X.s200[i - 20]) && X.c[i] > X.s50[i] && X.s50[i] > X.s150[i] && X.s150[i] > X.s200[i] && X.s200[i] > X.s200[i - 20];

  /* --------------------- danh sách mẫu hình --------------------- */
  // side: buy | sell | dist ; hz: kỳ hạn dùng để kiểm định & cổng
  const LIST = [
    { id: 'pocket', side: 'buy', hz: 'short', abbr: 'PP', name: 'Pocket pivot', who: 'Morales & Kacher',
      desc: 'Phiên tăng có khối lượng lớn hơn mọi phiên giảm trong 10 phiên trước, giá trên MA10 và MA50, đóng cửa nửa trên — dấu hiệu tổ chức gom hàng trong nền.',
      f(X, i) { if (i < 60 || !ok(X.s10[i], X.s50[i])) return false; if (!(X.c[i] > X.c[i - 1] && X.c[i] >= X.s10[i] && X.c[i] > X.s50[i] && X.c[i] <= X.s10[i] * 1.05 && upHalf(X, i))) return false; let mx = 0; for (let j = i - 10; j < i; j++) if (X.c[j] < X.c[j - 1]) mx = Math.max(mx, X.v[j]); return mx > 0 && X.v[i] > mx; } },
    { id: 'breakout', side: 'buy', hz: 'medium', abbr: 'BO', name: 'Phá nền có khối lượng', who: "O'Neil (CAN SLIM)",
      desc: 'Giá đóng cửa vượt đỉnh nền 30 phiên, khối lượng ≥ 1,5 lần trung bình 50 phiên, nền sâu không quá 25%, xu hướng dài hạn tăng.',
      f(X, i) { if (i < 220 || !ok(X.hh30[i - 1], X.ll30[i - 1], X.va50[i - 1], X.s50[i], X.s200[i])) return false; const depth = (X.hh30[i - 1] - X.ll30[i - 1]) / X.hh30[i - 1]; return X.c[i] > X.hh30[i - 1] && X.v[i] >= 1.5 * X.va50[i - 1] && depth <= 0.25 && X.c[i] > X.s50[i] && X.s50[i] > X.s200[i] && upHalf(X, i); } },
    { id: 'vcp', side: 'buy', hz: 'medium', abbr: 'VCP', name: 'VCP – co hẹp biến động', who: 'Minervini',
      desc: 'Đạt mẫu xu hướng (giá > MA50 > MA150 > MA200 đang lên), biên độ dao động thu hẹp dần, khối lượng cạn, rồi vượt đỉnh nền hẹp 10 phiên với khối lượng tăng.',
      f(X, i) { if (i < 260 || !trend2(X, i) || !ok(X.hi250[i], X.lo250[i], X.hh10[i - 1], X.va50[i - 1])) return false; if (X.c[i] < 1.25 * X.lo250[i] || X.c[i] < 0.75 * X.hi250[i]) return false; const rg = (a, b) => { let hi = -Infinity, lo = Infinity; for (let j = a; j <= b; j++) { hi = Math.max(hi, X.h[j]); lo = Math.min(lo, X.l[j]); } return (hi - lo) / hi; }; const r1 = rg(i - 30, i - 21), r2 = rg(i - 20, i - 11), r3 = rg(i - 10, i - 1); let vs = 0; for (let j = i - 10; j < i; j++) vs += X.v[j]; return r3 < r2 && r2 < r1 && r3 <= 0.1 && vs / 10 < 0.85 * X.va50[i - 1] && X.c[i] > X.hh10[i - 1] && X.v[i] >= 1.3 * X.va50[i - 1]; } },
    { id: 'pullback', side: 'buy', hz: 'short', abbr: 'PB', name: 'Điều chỉnh về EMA21 trong xu hướng tăng', who: 'Minervini / Weinstein',
      desc: 'Trong xu hướng tăng (giá > MA50 > MA200, MA50 đi lên), giá chỉnh về chạm EMA21 với khối lượng thấp rồi bật lên nến tăng.',
      f(X, i) { if (i < 220 || !ok(X.e21[i], X.s50[i], X.s200[i], X.s50[i - 10], X.va50[i - 1])) return false; if (!(X.c[i] > X.s50[i] && X.s50[i] > X.s200[i] && X.s50[i] > X.s50[i - 10])) return false; let touch = false, lowVol = true; for (let j = i - 3; j <= i; j++) { if (X.l[j] <= X.e21[j] * 1.01) touch = true; if (j < i && X.v[j] > X.va50[i - 1]) lowVol = false; } return touch && lowVol && X.c[i] > X.e21[i] && X.c[i] > X.o[i] && X.c[i] > X.c[i - 1]; } },
    { id: 'rsi2', side: 'buy', hz: 'short', abbr: 'R2', name: 'RSI(2) quá bán trên MA200', who: 'Larry Connors',
      desc: 'Giá trên MA200 (xu hướng dài hạn tăng) nhưng RSI 2 phiên dưới 10 — nhịp giảm ngắn quá mức, thường hồi lại.',
      f(X, i) { return ok(X.s200[i], X.rsi2[i]) && X.c[i] > X.s200[i] && X.rsi2[i] < 10; } },
    { id: 'squeeze', side: 'buy', hz: 'short', abbr: 'SQ', name: 'Squeeze bung lên', who: 'John Carter (TTM Squeeze)',
      desc: 'Dải Bollinger nằm trong kênh Keltner ít nhất 6 phiên (nén chặt) rồi bung ra, giá đóng cửa trên EMA20 và tăng.',
      f(X, i) { if (i < 30) return false; const sq = (j) => ok(X.bbU[j], X.bbL[j], X.e20[j], X.atr[j]) && X.bbU[j] < X.e20[j] + 1.5 * X.atr[j] && X.bbL[j] > X.e20[j] - 1.5 * X.atr[j]; if (sq(i)) return false; for (let j = i - 6; j < i; j++) if (!sq(j)) return false; return X.c[i] > X.e20[i] && X.c[i] > X.c[i - 1] && X.c[i] > X.o[i]; } },
    { id: 'spring', side: 'buy', hz: 'short', abbr: 'SP', name: 'Spring (rũ bỏ)', who: 'Wyckoff',
      desc: 'Giá đâm thủng đáy 20 phiên rồi đóng cửa trở lại trên đáy đó, nến rút chân với khối lượng lớn — bẫy bán tháo trước khi tăng.',
      f(X, i) { return i > 30 && ok(X.ll20[i - 1], X.va20[i - 1]) && X.l[i] < X.ll20[i - 1] && X.c[i] > X.ll20[i - 1] && upHalf(X, i) && X.v[i] >= X.va20[i - 1]; } },
    { id: 'rshigh', side: 'buy', hz: 'medium', abbr: 'RS', name: 'Đường RS lập đỉnh trước giá', who: "IBD / O'Neil",
      desc: 'Sức mạnh giá so với VN-Index lập đỉnh 1 năm trong khi giá còn dưới đỉnh 52 tuần ≥ 3% — cổ phiếu dẫn dắt thường báo trước như vậy.',
      f(X, i) { return i > 260 && X.rsHH && ok(X.rs[i], X.rsHH[i], X.hi250[i], X.s50[i]) && X.rs[i] >= X.rsHH[i] && X.c[i] < 0.97 * X.hi250[i] && X.c[i] > X.s50[i]; } },
    { id: 'hi52', side: 'buy', hz: 'long', abbr: '52W', name: 'Sát đỉnh 52 tuần', who: 'George & Hwang (2004)',
      desc: 'Giá đóng cửa trong 2% dưới đỉnh 52 tuần — nghiên cứu cho thấy cổ phiếu gần đỉnh 52 tuần thường tiếp tục mạnh.',
      f(X, i) { return i > 260 && ok(X.hi250[i], X.s200[i]) && X.c[i] >= 0.98 * X.hi250[i] && X.c[i] > X.s200[i]; } },
    { id: 'stage2', side: 'buy', hz: 'long', abbr: 'S2', name: 'Bắt đầu giai đoạn 2', who: 'Stan Weinstein',
      desc: 'Giá vượt lên MA150 (≈ MA 30 tuần) với khối lượng ≥ 2 lần trung bình, MA150 đã đi ngang hoặc hướng lên.',
      f(X, i) { return i > 200 && ok(X.s150[i], X.s150[i - 20], X.va50[i - 1]) && X.c[i] > X.s150[i] && X.c[i - 1] <= X.s150[i - 1] && X.s150[i] >= X.s150[i - 20] * 0.995 && X.v[i] >= 2 * X.va50[i - 1]; } },
    { id: 'golden', side: 'buy', hz: 'long', abbr: 'GC', name: 'Giao cắt vàng MA50/MA200', who: 'Kinh điển',
      desc: 'MA50 cắt lên MA200 và giá ở trên MA50.',
      f(X, i) { return i > 205 && ok(X.s50[i], X.s200[i], X.s50[i - 1], X.s200[i - 1]) && X.s50[i] > X.s200[i] && X.s50[i - 1] <= X.s200[i - 1] && X.c[i] > X.s50[i]; } },
    { id: 'tplus', side: 'buy', hz: 'short', abbr: 'T+', name: 'Robot T+ (MACD & SMA20, RVOL)', who: 'Lướt sóng T+ phổ biến tại VN',
      desc: 'MACD (12,26,9) trên đường tín hiệu, giá trên SMA20, nến tăng, khối lượng ≥ 0,85 lần trung bình 20 phiên.',
      pre(X, bars) { X._tp = Signals.tplusConds ? Signals.tplusConds(bars) : null; }, f(X, i) { return !!(X._tp && X._tp.buy(i)); } },
    // ---------------- bán / phân phối ----------------
    { id: 'distday', side: 'dist', hz: 'medium', abbr: 'PPh', name: 'Phiên phân phối dồn dập', who: "O'Neil",
      desc: 'Có ≥ 5 phiên phân phối trong 25 phiên (giá giảm ≥ 0,2% với khối lượng cao hơn phiên trước) — tổ chức đang xả hàng.',
      pre(X) { X._dd = X.c.map((x, i) => (i > 0 && x < X.c[i - 1] * 0.998 && X.v[i] > X.v[i - 1] ? 1 : 0)); },
      f(X, i) { if (i < 30) return false; let s = 0; for (let j = i - 24; j <= i; j++) s += X._dd[j]; return s >= 5; } },
    { id: 'churn', side: 'dist', hz: 'short', abbr: 'CH', name: 'Churning – khối lượng lớn giá không đi', who: "Wyckoff / O'Neil",
      desc: 'Gần đỉnh 20 phiên, khối lượng ≥ 1,5 lần trung bình nhưng giá gần như không tăng và đóng cửa nửa dưới cây nến — cung lớn đang hấp thụ cầu.',
      f(X, i) { return i > 60 && ok(X.cHH20[i], X.va50[i - 1]) && X.c[i] >= 0.97 * X.cHH20[i] && X.v[i] >= 1.5 * X.va50[i - 1] && X.c[i] <= X.c[i - 1] * 1.005 && loHalf(X, i); } },
    { id: 'climax', side: 'sell', hz: 'medium', abbr: 'CL', name: 'Tăng nóng kiệt sức (climax)', who: "O'Neil",
      desc: 'Giá tăng ≥ 25% trong 15 phiên, phiên hôm nay tăng mạnh nhất và khối lượng cao nhất 60 phiên — thường là đỉnh ngắn hạn.',
      f(X, i) { if (i < 70 || !ok(X.ll15[i])) return false; if (X.c[i] < 1.25 * X.ll15[i]) return false; const g = X.c[i] / X.c[i - 1]; for (let j = i - 14; j < i; j++) if (X.c[j] / X.c[j - 1] >= g) return false; for (let j = i - 60; j < i; j++) if (X.v[j] >= X.v[i]) return false; return true; } },
    { id: 'ma50break', side: 'sell', hz: 'medium', abbr: 'M50', name: 'Thủng MA50 với khối lượng lớn', who: "O'Neil",
      desc: 'Giá đóng cửa cắt xuống dưới MA50 với khối lượng ≥ 1,5 lần trung bình 50 phiên.',
      f(X, i) { return i > 60 && ok(X.s50[i], X.s50[i - 1], X.va50[i - 1]) && X.c[i] < X.s50[i] && X.c[i - 1] >= X.s50[i - 1] && X.v[i] >= 1.5 * X.va50[i - 1]; } },
    { id: 'upthrust', side: 'dist', hz: 'short', abbr: 'UT', name: 'Upthrust (phá đỉnh giả)', who: 'Wyckoff',
      desc: 'Giá vượt đỉnh 20 phiên trong phiên nhưng đóng cửa lại dưới đỉnh cũ, nửa dưới cây nến, khối lượng lớn.',
      f(X, i) { return i > 30 && ok(X.hh20[i - 1], X.va20[i - 1]) && X.h[i] > X.hh20[i - 1] && X.c[i] < X.hh20[i - 1] && loHalf(X, i) && X.v[i] >= X.va20[i - 1]; } },
    { id: 'obvdiv', side: 'dist', hz: 'medium', abbr: 'OBV', name: 'Phân kỳ OBV (giá lên, dòng tiền xuống)', who: 'Joseph Granville',
      desc: 'Giá đóng cửa lập đỉnh 20 phiên nhưng OBV thấp hơn đỉnh 20 phiên của nó rõ rệt — dòng tiền không xác nhận.',
      f(X, i) { if (i < 40 || !ok(X.cHH20[i], X.obvHH20[i])) return false; const span = Math.abs(X.obvHH20[i]) + 1; return X.c[i] >= X.cHH20[i] && X.obv[i] < X.obvHH20[i] - 0.15 * (X.obvHH20[i] - Math.min(...X.obv.slice(i - 19, i + 1))) && span > 0; } },
    { id: 'failbo', side: 'sell', hz: 'short', abbr: 'FB', name: 'Phá nền thất bại', who: "O'Neil",
      desc: 'Trong 10 phiên gần đây có phiên vượt đỉnh nền, nay giá rơi lại dưới mức phá nền hơn 3% — tín hiệu thất bại, nên cắt sớm.',
      f(X, i) { if (i < 50) return false; for (let k = i - 10; k < i; k++) { if (ok(X.hh30[k - 1]) && X.c[k] > X.hh30[k - 1]) return X.c[i] < X.hh30[k - 1] * 0.97; } return false; } },
    { id: 'deathx', side: 'sell', hz: 'long', abbr: 'DX', name: 'Giao cắt tử thần MA50/MA200', who: 'Kinh điển',
      desc: 'MA50 cắt xuống dưới MA200.',
      f(X, i) { return i > 205 && ok(X.s50[i], X.s200[i], X.s50[i - 1], X.s200[i - 1]) && X.s50[i] < X.s200[i] && X.s50[i - 1] >= X.s200[i - 1]; } },
    { id: 'tsell', side: 'sell', hz: 'short', abbr: 'T+B', name: 'Tín hiệu bán T+', who: 'Lướt sóng T+ phổ biến tại VN',
      desc: 'MACD dưới đường tín hiệu và giá đóng cửa thủng SMA20.',
      pre(X, bars) { if (!X._tp && Signals.tplusConds) X._tp = Signals.tplusConds(bars); }, f(X, i) { return !!(X._tp && X._tp.sell(i)); } },
  ];
  const BY = Object.fromEntries(LIST.map((s) => [s.id, s]));

  // Mốc xuất hiện (phiên đầu tiên điều kiện đúng) của mọi mẫu hình
  function detect(bars, index, from = 0) {
    const X = prep(bars, index); const out = {};
    for (const s of LIST) {
      if (s.pre) s.pre(X, bars);
      const ev = []; let prev = false;
      for (let i = Math.max(1, from); i < X.n; i++) { let cur = false; try { cur = !!s.f(X, i); } catch (e) { cur = false; } if (cur && !prev) ev.push(i); prev = cur; }
      out[s.id] = ev;
    }
    return { X, ev: out };
  }

  // Phiên phân phối của VN-Index trong 25 phiên gần nhất (O'Neil)
  function marketDist(index) {
    if (!index || index.length < 30) return null;
    const d = TA.distDays(index.map((b) => b.close), index.map((b) => b.volume));
    return d[d.length - 1];
  }

  // Trạng thái thị trường chung (chữ "M" của CAN SLIM) + điều kiện mở lại mua mới:
  // ngày xác nhận xu hướng tăng (follow-through day) = từ phiên thứ 4 của nhịp hồi, VN-Index tăng ≥ 1,2%
  // với khối lượng cao hơn phiên trước, và chưa thủng đáy của nhịp hồi.
  function regime(index) {
    if (!index || index.length < 210) return null;
    const c = index.map((b) => b.close), v = index.map((b) => b.volume), n = c.length, i = n - 1;
    const s50 = TA.sma(c, 50)[i], s200 = TA.sma(c, 200)[i], dd = marketDist(index);
    // đáy gần nhất trong 40 phiên
    let L = n - 40; for (let j = n - 40; j < n; j++) if (c[j] <= c[L]) L = j;
    let ftd = null;
    for (let j = L + 3; j < n; j++) if (c[j] >= c[j - 1] * 1.012 && v[j] > v[j - 1]) { ftd = j; break; }
    const hi40 = Math.max(...c.slice(n - 40)); const off = (c[i] / hi40 - 1) * 100; const fromLow = (c[i] / c[L] - 1) * 100;
    const day = (k) => new Date(index[k].time * 1000).toISOString().slice(0, 10).split('-').reverse().join('/');
    let key, label, cls, act;
    if (c[i] > s50 && s50 > s200 && dd <= 4) { key = 'up'; label = 'Xu hướng tăng xác nhận'; cls = 'up'; act = 'Được mua mới theo đúng quy tắc, tỷ trọng đầy đủ.'; }
    else if (c[i] > s50 && dd <= 5) { key = 'pressure'; label = 'Tăng nhưng còn áp lực'; cls = 'ref'; act = 'Chỉ mua mã dẫn dắt đạt đủ quy tắc, tỷ trọng giảm.'; }
    else if (dd >= 6) { key = 'down'; label = 'Thị trường điều chỉnh, phân phối dồn dập'; cls = 'down'; act = `VN-Index có ${dd} ngày phân phối trong 25 phiên: không mua mới, siết cắt lỗ mã đang nắm. Mở lại khi số ngày phân phối về ≤ 5 và có ngày xác nhận tăng (tăng ≥ 1,2% với khối lượng cao hơn phiên trước, từ phiên thứ 4 của nhịp hồi).`; }
    else if (ftd != null && ftd >= n - 25 && c[i] > c[L]) { key = 'ftd'; label = 'Vừa có ngày xác nhận tăng'; cls = 'ref'; act = `Ngày xác nhận ${day(ftd)}: được mua thăm dò mã dẫn dắt (≤ 1/2 tỷ trọng), dừng ngay nếu VN-Index thủng ${U.num(c[L], 0)}.`; }
    else if (L < n - 1 && L > n - 40 && fromLow > 0) { key = 'rally'; label = 'Đang hồi, chờ ngày xác nhận'; cls = 'down'; act = `Chưa mua mới. Chờ từ phiên thứ 4 của nhịp hồi có phiên VN-Index tăng ≥ 1,2% với khối lượng cao hơn phiên trước (đáy nhịp hồi ${U.num(c[L], 0)} ngày ${day(L)}).`; }
    else { key = 'down'; label = 'Thị trường điều chỉnh'; cls = 'down'; act = 'Không mua mới; ưu tiên giữ tiền, siết cắt lỗ mã đang nắm. Theo dõi danh sách dẫn dắt để mua khi thị trường xác nhận tăng.'; }
    return { key, label, cls, act, close: c[i], s50, s200, dd, low: c[L], lowDay: day(L), ftd: ftd != null ? day(ftd) : null, off, fromLow, day: day(i) };
  }

  /* --------------------- kiểm định trên lịch sử --------------------- */
  const wilson = (w, n) => { if (!n) return [null, null]; const p = w / n, z = 1.96, d = 1 + z * z / n, cen = (p + z * z / (2 * n)) / d, half = (z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n))) / d; return [(cen - half) * 100, (cen + half) * 100]; };
  // kết quả 1 lệnh mua tại tín hiệu phiên i theo kế hoạch kỳ hạn k
  function buyOutcome(X, i, k, fee, tax) {
    const P = HZ[k]; const e = i + 1; if (e >= X.n || !ok(X.atr[i])) return null;
    const px = X.o[e] || X.c[i]; const sd = Math.min(P.stopAtr * X.atr[i], px * P.maxStop / 100); const stop = px - sd, tgt = px + P.R * sd;
    let exit = null, win = false, bars = 0;
    for (let j = e + 2; j < Math.min(X.n, e + 1 + P.H); j++) { // chỉ bán được từ T+2
      bars = j - e;
      if (X.l[j] <= stop) { exit = Math.min(X.o[j], stop); break; }
      if (X.h[j] >= tgt) { exit = Math.max(X.o[j], tgt); win = true; break; }
    }
    if (exit == null) { const j = Math.min(X.n - 1, e + P.H); if (j - e < P.H && j === X.n - 1) return null; exit = X.c[j]; bars = j - e; }
    const ret = ((exit * (1 - fee - tax)) / (px * (1 + fee)) - 1) * 100;
    if (exit != null && !win) win = false;
    return { win, ret, bars };
  }
  // tín hiệu bán/phân phối "đúng" nếu giá giảm 1R trước khi tăng 1R (R theo ATR của kỳ hạn)
  function sellOutcome(X, i, k) {
    const P = HZ[k]; if (!ok(X.atr[i])) return null; const d = Math.min(P.stopAtr * X.atr[i], X.c[i] * P.maxStop / 100); const up = X.c[i] + d, dn = X.c[i] - d;
    for (let j = i + 1; j < Math.min(X.n, i + 1 + P.H); j++) { const hitD = X.l[j] <= dn, hitU = X.h[j] >= up; if (hitD) return { win: true, ret: (X.c[Math.min(X.n - 1, i + P.H)] / X.c[i] - 1) * 100 }; if (hitU) return { win: false, ret: (X.c[Math.min(X.n - 1, i + P.H)] / X.c[i] - 1) * 100 }; }
    return null;
  }
  const blank = () => ({ n: 0, w: 0, r: 0 });
  const add = (a, o) => { if (!o) return; a.n++; if (o.win) a.w++; a.r += o.ret; };
  const fin = (a, base) => { const [lo, hi] = wilson(a.w, a.n); const win = a.n ? (a.w / a.n) * 100 : null; return { n: a.n, win, lo, hi, avg: a.n ? a.r / a.n : null, base, edge: win != null && base != null ? win - base : null }; };

  // tăng số này khi cách kiểm định thay đổi → app tự kiểm định lại (2: sửa lỗi chỉ dùng 2 năm dữ liệu đã đệm)
  const STATS_VER = 2;
  async function validate({ symbols, onProgress, risk } = {}) {
    const fee = ((risk && risk.feePct) || 0.15) / 100, tax = ((risk && risk.taxPct) || 0.1) / 100;
    const index = await MD.daily('VNINDEX', { years: 11, minFresh: 3600 });
    // Lưu tiến độ sau mỗi mã: điện thoại tắt app giữa chừng thì lần mở sau chạy tiếp, không làm lại từ đầu
    const key = symbols.join(','); const ck = U.store.get('setupRunCk', null);
    const resume = ck && ck.ver === STATS_VER && ck.key === key && Date.now() - ck.at < 3 * 86400e3 ? ck : null;
    let acc = {}; let base = { short: { all: blank(), b1: blank(), b0: blank() }, medium: { all: blank(), b1: blank(), b0: blank() }, long: { all: blank(), b1: blank(), b0: blank() } };
    let sbase = { short: blank(), medium: blank(), long: blank() }; let per = {}; const done = new Set();
    LIST.forEach((s) => { acc[s.id] = { all: blank(), b1: blank(), b0: blank() }; });
    if (resume) { ({ acc, base, sbase, per } = resume); resume.done.forEach((x) => done.add(x)); LIST.forEach((s) => { if (!acc[s.id]) acc[s.id] = { all: blank(), b1: blank(), b0: blank() }; }); }
    let k = 0;
    for (const sym of symbols) {
      k++; if (onProgress) onProgress(`Kiểm định mẫu hình ${sym}`, k, symbols.length);
      if (done.has(sym)) continue;
      let bars; try { bars = await MD.daily(sym, { years: 11, minFresh: 3600 }); } catch (e) { continue; }
      if (!bars || bars.length < 300) continue;
      const { X, ev } = detect(bars, index);
      // tỷ lệ nền: vào lệnh mỗi 5 phiên bất kỳ
      for (let i = 220; i < X.n - 2; i += 5) for (const hz of Object.keys(HZ)) { const o = buyOutcome(X, i, hz, fee, tax); add(base[hz].all, o); if (X.mkt[i] != null) add(base[hz][X.mkt[i] ? 'b1' : 'b0'], o); add(sbase[hz], sellOutcome(X, i, hz)); }
      per[sym] = {};
      for (const s of LIST) {
        const ps = blank();
        for (const i of ev[s.id]) {
          if (i < 200) continue;
          const o = s.side === 'buy' ? buyOutcome(X, i, s.hz, fee, tax) : sellOutcome(X, i, s.hz);
          add(acc[s.id].all, o); add(ps, o); if (X.mkt[i] != null) add(acc[s.id][X.mkt[i] ? 'b1' : 'b0'], o);
        }
        if (ps.n) per[sym][s.id] = { n: ps.n, win: (ps.w / ps.n) * 100 };
      }
      done.add(sym);
      U.store.set('setupRunCk', { ver: STATS_VER, key, at: (resume && resume.at) || Date.now(), done: [...done], acc, base, sbase, per });
      if (k % 2 === 0) await new Promise((r) => setTimeout(r, 0));
    }
    const B = Object.fromEntries(Object.entries(base).map(([hz, x]) => [hz, { all: fin(x.all), b1: fin(x.b1), b0: fin(x.b0) }]));
    const SB = Object.fromEntries(Object.entries(sbase).map(([hz, x]) => [hz, fin(x)]));
    const stats = {};
    for (const s of LIST) {
      const bAll = s.side === 'buy' ? B[s.hz].all.win : SB[s.hz].win;
      stats[s.id] = { all: fin(acc[s.id].all, bAll), b1: fin(acc[s.id].b1, s.side === 'buy' ? B[s.hz].b1.win : bAll), b0: fin(acc[s.id].b0, s.side === 'buy' ? B[s.hz].b0.win : bAll) };
    }
    const res = { ver: STATS_VER, date: U.todayISO(), at: Date.now(), symbols: symbols.length, base: B, sellBase: SB, stats, per };
    U.store.set('setupStats', res); U.store.set('setupRunCk', null);
    return res;
  }

  /* --------------------- quét hiện tại + cổng xác suất cao --------------------- */
  const cfg = (app) => ({ ...CFG_DEF, ...(((app && app.state) || {}).hc || {}) });
  // ev cuối: mẫu hình xuất hiện trong `recent` phiên gần nhất
  function scan(bars, index, recent = 3) {
    if (!bars || bars.length < 60) return { active: [], X: null };
    const from = Math.max(1, bars.length - Math.max(recent, 30));
    const { X, ev } = detect(bars, index, from - 30 > 0 ? from - 30 : 1);
    const active = [];
    for (const s of LIST) { const last = ev[s.id].filter((i) => i >= X.n - recent).pop(); if (last != null) active.push({ id: s.id, ago: X.n - 1 - last, day: iso(X.t[last]) }); }
    return { active, X, mkt: X.mkt[X.n - 1] };
  }
  function evidence(id, mkt, st, minN) {
    const s = st && st.stats && st.stats[id]; if (!s) return null;
    const r = mkt === 1 && s.b1.n >= minN ? { ...s.b1, regime: 'thị trường tăng' } : mkt === 0 && s.b0.n >= minN ? { ...s.b0, regime: 'thị trường giảm' } : { ...s.all, regime: 'mọi giai đoạn' };
    r.edgeOk = r.n >= minN && r.lo != null && r.base != null && r.lo > r.base && (BY[id].side !== 'buy' || r.avg > 0);
    return r;
  }

  // d: Agents.decide; sc: scan(); idx: nến VN-Index
  // fa: kết quả FA.evaluate (cơ bản doanh nghiệp); undefined = lấy kết quả gần nhất đã tính cho mã; false = bỏ qua
  function gate(d, sc, idx, app, sym, fa) {
    if (fa === undefined && window.FA) fa = FA.ev[sym] || null;
    const C = cfg(app); const st = U.store.get('setupStats', null); const md = marketDist(idx);
    const act = (sc.active || []).map((a) => ({ ...a, s: BY[a.id], ev: evidence(a.id, sc.mkt, st, C.minN) }));
    const sells = act.filter((a) => a.s.side !== 'buy');
    const out = { cfg: C, statsDate: st ? st.date : null, mktDist: md, mkt: sc.mkt, active: act, horizons: {} };
    for (const [k, h] of Object.entries(d.horizons || {})) {
      const agreePct = h.voters ? (h.agree / h.voters) * 100 : 0;
      const buys = act.filter((a) => a.s.side === 'buy' && (a.s.hz === k || (k === 'long' && a.s.hz === 'medium') || (k === 'medium' && a.s.hz === 'long')));
      const proven = buys.filter((a) => a.ev && a.ev.edgeOk).sort((a, b) => b.ev.win - a.ev.win);
      const best = proven[0] || null;
      const per = best && st && st.per && st.per[sym] ? st.per[sym][best.id] : null;
      const symBad = !!(per && per.n >= 10 && best.ev.base != null && per.win < best.ev.base - 10);
      const warn = sells.filter((a) => a.ev ? a.ev.edgeOk : true);
      const checks = [
        { t: `Hội đồng ${h.abbr} cho MUA (${h.score100}/100)`, ok: h.cls === 'up' },
        { t: `Đồng thuận cao: ≥ ${C.minAgree}% agent cùng chiều (${h.agree}/${h.voters})`, ok: agreePct >= C.minAgree },
        { t: best ? `Mẫu hình đã kiểm định có lợi thế: ${best.s.name}` : (buys.length ? `Có mẫu hình (${buys.map((a) => a.s.abbr).join(', ')}) nhưng chưa chứng minh lợi thế trên dữ liệu VN` : 'Có mẫu hình mua mới xuất hiện'), ok: !C.needSetup || !!best, na: !C.needSetup },
        { t: best ? `Xác suất thắng ${U.num(best.ev.win, 0)}% (KTC ${U.num(best.ev.lo, 0)}–${U.num(best.ev.hi, 0)}%) ≥ ${winNeed(C, k)}% · ngẫu nhiên ${U.num(best.ev.base, 0)}%` : `Xác suất thắng ≥ ${winNeed(C, k)}%`, ok: !!best && best.ev.win >= winNeed(C, k) },
        { t: warn.length ? `Không có cảnh báo bán/phân phối (đang có: ${warn.map((a) => a.s.abbr).join(', ')})` : 'Không có cảnh báo bán/phân phối', ok: !warn.length },
        { t: md == null ? 'Thị trường chung không bị phân phối dồn dập' : `VN-Index ${md} phiên phân phối/25 phiên (tối đa ${C.maxMktDist - 1})`, ok: md == null || md < C.maxMktDist },
        { t: symBad ? `Mã này phản ứng kém với ${best.s.name} (${per.n} lần, thắng ${U.num(per.win, 0)}%)` : 'Mã không phản ứng kém với mẫu hình', ok: !symBad },
      ];
      const fc = window.FA ? FA.need(k, fa, C) : null; if (fc) checks.splice(2, 0, fc);
      const pass = checks.every((c) => c.ok || c.na);
      const up = h.cls === 'up';
      let label, cls;
      if (pass) { label = 'MUA – XÁC SUẤT CAO'; cls = 'up'; }
      else if (warn.length && (h.cls !== 'up')) { label = warn.some((a) => a.s.side === 'sell') ? 'BÁN – TÍN HIỆU XẤU' : 'CẢNH BÁO PHÂN PHỐI'; cls = 'down'; }
      else if (up) { label = 'MUA – CHỜ ĐỦ ĐIỀU KIỆN'; cls = 'ref'; }
      else if (buys.length) { label = 'TÍN HIỆU SỚM – THEO DÕI'; cls = 'ref'; }
      else { label = h.action; cls = h.cls; }
      out.horizons[k] = { pass, label, cls, best, buys, checks, p: best ? best.ev.win : null, lo: best ? best.ev.lo : null, n: best ? best.ev.n : 0 };
    }
    out.anyPass = Object.values(out.horizons).some((x) => x.pass);
    out.distWarn = sells;
    return out;
  }

  /* --------------------- giao diện --------------------- */
  const UI = {};
  UI.panel = (app, g, hk) => {
    if (!g) return '';
    const hz = g.horizons[hk]; if (!hz) return '';
    const st = g.statsDate;
    const row = (a) => { const e = a.ev; return `<div class="su-row ${a.s.side}"><b>${a.s.abbr}</b><span>${U.esc(a.s.name)} <small class="muted">· ${U.esc(a.s.who)} · ${a.ago ? a.ago + ' phiên trước' : 'phiên gần nhất'}</small></span>
      <em>${e && e.n ? `${a.s.side === 'buy' ? 'thắng' : 'đúng'} ${U.num(e.win, 0)}% <small>(${e.n} lần; ngẫu nhiên ${U.num(e.base, 0)}%)</small>${e.edgeOk ? ' ✓' : ''}` : '<small class="muted">chưa kiểm định</small>'}</em></div>`; };
    return `<div class="su-box">
      <div class="su-h"><span class="pill ${hz.cls}">${hz.label}</span>${hz.p != null ? `<span class="su-p">Xác suất thắng <b>${U.num(hz.p, 0)}%</b> <small>KTC 95% ${U.num(hz.lo, 0)}–${U.num(hz.best.ev.hi, 0)}% · ${hz.n} lần</small></span>` : ''}</div>
      <ul class="su-ck">${hz.checks.map((c) => `<li class="${c.na ? 'na' : c.ok ? 'ok' : 'no'}">${c.na ? '–' : c.ok ? '✓' : '✗'} ${U.esc(c.t)}</li>`).join('')}</ul>
      ${g.active.length ? `<div class="su-list">${g.active.map(row).join('')}</div>` : '<div class="muted small">Chưa có mẫu hình mua/bán nào xuất hiện trong 3 phiên gần nhất.</div>'}
      <div class="note">${st ? `Xác suất đo trên dữ liệu VN (rà soát ngày ${st.split('-').reverse().join('/')}): thắng = chạm MT1 trước cắt lỗ, vào lệnh giá mở cửa phiên sau, bán từ T+2, đã trừ phí thuế.` : '<b>Chưa kiểm định mẫu hình</b> — vào Rà soát → "Kiểm định mẫu hình chuyên gia" (tự chạy khi có dữ liệu thật). Khi chưa kiểm định, app không đưa ra "MUA – XÁC SUẤT CAO".'}</div></div>`;
  };

  UI.reviewHtml = (app, compact) => {
    const st = U.store.get('setupStats', null); const sv = app.setupRun || {}; const C = cfg(app);
    const prog = sv.running ? `<div class="rv-prog"><i style="width:${sv.total ? (sv.done / sv.total) * 100 : 4}%"></i></div><div class="muted small">${U.esc(sv.label || '')}</div>` : '';
    const hzName = { short: 'NH', medium: 'TH', long: 'DH' };
    const rows = (side) => LIST.filter((s) => (side === 'buy' ? s.side === 'buy' : s.side !== 'buy')).map((s) => {
      const x = st && st.stats[s.id]; if (!x) return `<tr><td><b>${s.abbr}</b> ${U.esc(s.name)}<br><small class="muted">${U.esc(s.who)}</small></td><td colspan="5" class="muted">chưa kiểm định</td></tr>`;
      const e = evidence(s.id, null, st, C.minN); const a = x.all;
      if (compact) return `<div class="su-row ${s.side}"><b>${s.abbr}</b><span>${U.esc(s.name)} <small class="muted">· ${U.esc(s.who)} · ${hzName[s.hz]}</small><br>
        <small>${a.n} lần · ${s.side === 'buy' ? 'thắng' : 'đúng'} <b class="${a.edge > 0 ? 'up' : 'down'}">${a.win == null ? '—' : U.num(a.win, 0) + '%'}</b>${a.lo == null ? '' : ` (${U.num(a.lo, 0)}–${U.num(a.hi, 0)})`} · ngẫu nhiên ${a.base == null ? '—' : U.num(a.base, 0) + '%'} · ${s.side === 'buy' ? 'LN TB' : 'giá sau đó'} <span class="${U.cls(a.avg)}">${a.avg == null ? '—' : U.pct(a.avg, 1)}</span></small></span>
        <em>${e && e.edgeOk ? '<span class="pill up">Có lợi thế</span>' : '<span class="pill ref">Không dùng</span>'}</em></div>`;
      return `<tr><td><b>${s.abbr}</b> ${U.esc(s.name)}<br><small class="muted">${U.esc(s.who)} · ${hzName[s.hz]}</small></td><td>${a.n}</td>
        <td><b class="${a.edge > 0 ? 'up' : 'down'}">${a.win == null ? '—' : U.num(a.win, 0) + '%'}</b><small> ${a.lo == null ? '' : `(${U.num(a.lo, 0)}–${U.num(a.hi, 0)})`}</small></td>
        <td>${a.base == null ? '—' : U.num(a.base, 0) + '%'}</td><td class="${U.cls(a.avg)}">${a.avg == null ? '—' : U.pct(a.avg, 1)}</td>
        <td>${e && e.edgeOk ? '<span class="pill up">Có lợi thế</span>' : '<span class="pill ref">Không dùng</span>'}</td></tr>`;
    }).join('');
    return `<section class="card"><h4>${U.icon('target', 14)} Kiểm định mẫu hình & chỉ báo chuyên gia</h4>
      <div class="toolbar-line"><button class="btn sm primary" data-su="run" ${sv.running ? 'disabled' : ''}>${U.icon('refresh', 13)} ${sv.running ? 'Đang kiểm định…' : 'Kiểm định trên VN30 ~10 năm'}</button>
        ${st ? `<span class="muted small">Lần gần nhất ${st.date.split('-').reverse().join('/')} · ${st.symbols} mã</span>` : ''}</div>${prog}
      ${st && compact ? `<div class="mini-h">Mẫu hình MUA</div><div class="su-list">${rows('buy')}</div><div class="mini-h">Tín hiệu BÁN / PHÂN PHỐI</div><div class="su-list">${rows('sell')}</div>` : ''}
      ${st && !compact ? `<div class="scroll"><table class="tbl su"><thead><tr><th>Mẫu hình MUA</th><th>Lần</th><th>Thắng (KTC 95%)</th><th>Ngẫu nhiên</th><th>LN TB</th><th></th></tr></thead><tbody>${rows('buy')}</tbody></table></div>
      <div class="scroll"><table class="tbl su"><thead><tr><th>Tín hiệu BÁN / PHÂN PHỐI</th><th>Lần</th><th>Đúng (KTC 95%)</th><th>Ngẫu nhiên</th><th>Giá sau đó</th><th></th></tr></thead><tbody>${rows('sell')}</tbody></table></div>` : ''}${st ? '' : '<div class="empty">Bấm để đo từng mẫu hình trên dữ liệu VN30 (~10 năm). Mất khoảng 30–90 giây.</div>'}
      <h4>${U.icon('sliders', 14)} Cổng "MUA – XÁC SUẤT CAO"</h4>
      <div class="form-grid">
        <label class="chk"><input type="checkbox" data-hc="on" ${C.on ? 'checked' : ''}> Chỉ khuyến nghị khi đạt cổng (danh mục đề xuất, Robot, cảnh báo)</label>
        <label class="chk"><input type="checkbox" data-hc="fa" ${C.fa !== false ? 'checked' : ''}> Trung/dài hạn phải đạt lọc cơ bản (TH: CAN SLIM · DH: Buffett + Graham/Lynch/Greenblatt + F-score)</label>
        <label>Xác suất thắng tối thiểu (%, 0 = tự động: NH ${winNeed({ minWin: 0 }, 'short')}%, TH/DH ${winNeed({ minWin: 0 }, 'medium')}%)<input class="input" type="number" min="0" max="90" data-hc="minWin" value="${C.minWin}"></label>
        <label>Đồng thuận agent tối thiểu (%)<input class="input" type="number" min="50" max="100" data-hc="minAgree" value="${C.minAgree}"></label>
        <label>Số lần lịch sử tối thiểu<input class="input" type="number" min="10" max="500" data-hc="minN" value="${C.minN}"></label>
        <label>Chặn mua khi VN-Index có ≥ … phiên phân phối/25<input class="input" type="number" min="3" max="12" data-hc="maxMktDist" value="${C.maxMktDist}"></label>
      </div>
      <div class="note">Thắng = chạm mục tiêu 1 trước cắt lỗ (NH 1,5R, TH/DH 2R); "ngẫu nhiên" = cùng quy tắc nhưng vào lệnh ở phiên bất kỳ. Mẫu hình chỉ được dùng khi cận dưới khoảng tin cậy 95% của tỷ lệ thắng cao hơn tỷ lệ ngẫu nhiên và lãi trung bình dương. Tín hiệu BÁN "đúng" = giá giảm 1R trước khi tăng 1R. Đặt ngưỡng cao thì khuyến nghị ít đi — có thể nhiều ngày không có mã nào đạt.</div></section>`;
  };

  UI.run = async (app) => {
    if (app.setupRun && app.setupRun.running) return;
    if (DataAPI.demo) { U.toast('Đang dùng dữ liệu mẫu — không kiểm định', 'warn'); return; }
    app.setupRun = { running: true, label: 'Chuẩn bị', done: 0, total: 0 };
    const redraw = () => app.renderReview && app.renderReview(); redraw();
    try {
      const syms = [...new Set([...(await DataAPI.indexMembers('VN30')), ...((app.state.watchlist || []).filter((s) => !U.isIndex(s)))])].slice(0, 45);
      const r = await validate({ symbols: syms, risk: app.state.risk, onProgress: (label, done, total) => { Object.assign(app.setupRun, { label, done, total }); redraw(); } });
      const good = Object.keys(r.stats).filter((id) => { const e = evidence(id, null, r, cfg(app).minN); return e && e.edgeOk; });
      U.toast(`Kiểm định xong: ${good.length}/${LIST.length} mẫu hình có lợi thế trên dữ liệu VN`, 'ok', 5000);
      app.recomputeDecision && app.recomputeDecision();
    } catch (e) { console.error(e); U.toast('Lỗi kiểm định: ' + e.message, 'err'); }
    app.setupRun = { running: false }; redraw();
  };
  UI.onClick = (app, e) => { const b = e.target.closest('[data-su]'); if (b && b.dataset.su === 'run') { UI.run(app); return true; } return false; };
  UI.onChange = (app, e) => {
    const t = e.target; if (!t.matches('[data-hc]')) return false;
    const k = t.dataset.hc; app.state.hc = { ...cfg(app), [k]: t.type === 'checkbox' ? t.checked : +t.value };
    app.saveState(); app.recomputeDecision && app.recomputeDecision(); return true;
  };
  // tự kiểm định nếu chưa có hoặc quá 7 ngày (chạy nền khi có dữ liệu thật)
  UI.auto = (app) => {
    const st = U.store.get('setupStats', null);
    if (DataAPI.demo || (st && st.ver === STATS_VER && Date.now() - st.at < 7 * 86400e3) || (app.setupRun && app.setupRun.running) || UI._auto) return;
    UI._auto = true; setTimeout(() => UI.run(app), 4000);
  };

  // tín hiệu trên biểu đồ (robot "Mẫu hình chuyên gia")
  function chartEvents(bars) {
    const { ev } = detect(bars, null); const out = [];
    for (const s of LIST) { if (s.id === 'tplus' || s.id === 'tsell' || s.id === 'rshigh') continue; for (const i of ev[s.id]) out.push({ i, type: s.side === 'buy' ? 'bull' : 'bear', label: s.abbr }); }
    return out.sort((a, b) => a.i - b.i);
  }

  window.Setups = { LIST, BY, HZ, CFG_DEF, detect, scan, gate, validate, evidence, marketDist, regime, chartEvents, cfg, winNeed };
  window.SetupsUI = UI;
})();
