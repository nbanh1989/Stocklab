/* =====================================================================
 * THƯ VIỆN CHỈ BÁO KỸ THUẬT (hàm thuần, không phụ thuộc giao diện)
 * ---------------------------------------------------------------------
 * Mọi hàm nhận mảng số (cùng độ dài với số nến) và trả mảng cùng độ dài,
 * vị trí chưa đủ dữ liệu = null. Muốn thêm chỉ báo mới: viết hàm ở đây,
 * rồi khai báo cách vẽ trong js/registry.js.
 * ===================================================================== */
(function () {
  const TA = {};
  const nulls = (n) => new Array(n).fill(null);
  const firstValid = (a) => { for (let i = 0; i < a.length; i++) if (a[i] != null && isFinite(a[i])) return i; return a.length; };
  TA.firstValid = firstValid;

  /* ---------- Trung bình động ---------- */
  TA.sma = (a, n) => {
    const out = nulls(a.length); const s = firstValid(a); let sum = 0;
    for (let i = s; i < a.length; i++) {
      sum += a[i]; if (i - s >= n) sum -= a[i - n];
      if (i - s >= n - 1) out[i] = sum / n;
    }
    return out;
  };
  TA.ema = (a, n) => {
    const out = nulls(a.length); const s = firstValid(a); const k = 2 / (n + 1);
    if (a.length - s < n) return out;
    let prev = 0; for (let i = s; i < s + n; i++) prev += a[i]; prev /= n; out[s + n - 1] = prev;
    for (let i = s + n; i < a.length; i++) { prev = a[i] * k + prev * (1 - k); out[i] = prev; }
    return out;
  };
  // Trung bình Wilder (dùng cho RSI, ATR)
  TA.rma = (a, n) => {
    const out = nulls(a.length); const s = firstValid(a);
    if (a.length - s < n) return out;
    let prev = 0; for (let i = s; i < s + n; i++) prev += a[i]; prev /= n; out[s + n - 1] = prev;
    for (let i = s + n; i < a.length; i++) { prev = (prev * (n - 1) + a[i]) / n; out[i] = prev; }
    return out;
  };
  TA.wma = (a, n) => {
    const out = nulls(a.length); const s = firstValid(a); const den = (n * (n + 1)) / 2;
    for (let i = s + n - 1; i < a.length; i++) { let sum = 0; for (let j = 0; j < n; j++) sum += a[i - j] * (n - j); out[i] = sum / den; }
    return out;
  };
  TA.dema = (a, n) => { const e1 = TA.ema(a, n); const e2 = TA.ema(e1, n); return e1.map((v, i) => (v == null || e2[i] == null ? null : 2 * v - e2[i])); };
  TA.ma = (type, a, n) => (type === 'EMA' ? TA.ema(a, n) : type === 'WMA' ? TA.wma(a, n) : TA.sma(a, n));

  TA.stdev = (a, n) => {
    const out = nulls(a.length); const m = TA.sma(a, n);
    for (let i = 0; i < a.length; i++) {
      if (m[i] == null) continue; let s = 0;
      for (let j = i - n + 1; j <= i; j++) s += (a[j] - m[i]) ** 2;
      out[i] = Math.sqrt(s / n);
    }
    return out;
  };
  TA.hhv = (a, n) => a.map((_, i) => { if (i < n - 1) return null; let m = -Infinity; for (let j = i - n + 1; j <= i; j++) if (a[j] > m) m = a[j]; return m; });
  TA.llv = (a, n) => a.map((_, i) => { if (i < n - 1) return null; let m = Infinity; for (let j = i - n + 1; j <= i; j++) if (a[j] < m) m = a[j]; return m; });
  TA.ref = (a, k) => a.map((_, i) => (i - k >= 0 && i - k < a.length ? a[i - k] : null));

  /* ---------- Dao động ---------- */
  TA.rsi = (c, n = 14) => {
    const g = nulls(c.length), l = nulls(c.length);
    for (let i = 1; i < c.length; i++) { const d = c[i] - c[i - 1]; g[i] = Math.max(d, 0); l[i] = Math.max(-d, 0); }
    const ag = TA.rma(g, n), al = TA.rma(l, n);
    return c.map((_, i) => (ag[i] == null ? null : al[i] === 0 ? 100 : 100 - 100 / (1 + ag[i] / al[i])));
  };
  TA.macd = (c, fast = 12, slow = 26, sig = 9) => {
    const ef = TA.ema(c, fast), es = TA.ema(c, slow);
    const macd = c.map((_, i) => (ef[i] == null || es[i] == null ? null : ef[i] - es[i]));
    const signal = TA.ema(macd, sig);
    const hist = macd.map((v, i) => (v == null || signal[i] == null ? null : v - signal[i]));
    return { macd, signal, hist };
  };
  TA.stoch = (h, l, c, k = 14, sk = 3, sd = 3) => {
    const hh = TA.hhv(h, k), ll = TA.llv(l, k);
    const raw = c.map((v, i) => (hh[i] == null ? null : hh[i] === ll[i] ? 50 : (100 * (v - ll[i])) / (hh[i] - ll[i])));
    const K = TA.sma(raw, sk); const Dd = TA.sma(K, sd);
    return { k: K, d: Dd };
  };
  TA.mfi = (h, l, c, v, n = 14) => {
    const tp = c.map((x, i) => (h[i] + l[i] + x) / 3);
    const out = nulls(c.length);
    for (let i = n; i < c.length; i++) {
      let pos = 0, neg = 0;
      for (let j = i - n + 1; j <= i; j++) { const mf = tp[j] * v[j]; if (tp[j] > tp[j - 1]) pos += mf; else if (tp[j] < tp[j - 1]) neg += mf; }
      out[i] = neg === 0 ? 100 : 100 - 100 / (1 + pos / neg);
    }
    return out;
  };
  TA.obv = (c, v) => { let s = 0; return c.map((x, i) => { if (i > 0) s += x > c[i - 1] ? v[i] : x < c[i - 1] ? -v[i] : 0; return s; }); };
  TA.tr = (h, l, c) => h.map((x, i) => (i === 0 ? x - l[i] : Math.max(x - l[i], Math.abs(x - c[i - 1]), Math.abs(l[i] - c[i - 1]))));
  TA.atr = (h, l, c, n = 14) => TA.rma(TA.tr(h, l, c), n);

  /* ---------- Xu hướng ---------- */
  TA.bollinger = (c, n = 20, k = 2) => {
    const mid = TA.sma(c, n), sd = TA.stdev(c, n);
    return { mid, upper: mid.map((m, i) => (m == null ? null : m + k * sd[i])), lower: mid.map((m, i) => (m == null ? null : m - k * sd[i])) };
  };

  TA.sar = (h, l, step = 0.02, max = 0.2) => {
    const n = h.length, out = nulls(n); if (n < 3) return out;
    let up = h[1] > h[0], af = step, ep = up ? h[1] : l[1], sar = up ? l[0] : h[0];
    for (let i = 1; i < n; i++) {
      sar = sar + af * (ep - sar);
      if (up) {
        sar = Math.min(sar, l[i - 1], i > 1 ? l[i - 2] : l[i - 1]);
        if (l[i] < sar) { up = false; sar = ep; ep = l[i]; af = step; }
        else if (h[i] > ep) { ep = h[i]; af = Math.min(af + step, max); }
      } else {
        sar = Math.max(sar, h[i - 1], i > 1 ? h[i - 2] : h[i - 1]);
        if (h[i] > sar) { up = true; sar = ep; ep = h[i]; af = step; }
        else if (l[i] < ep) { ep = l[i]; af = Math.min(af + step, max); }
      }
      out[i] = sar;
    }
    return out;
  };

  // Ichimoku: spanA/spanB dài hơn số nến 'disp' phần tử (phần mây tương lai)
  TA.ichimoku = (h, l, c, t = 9, k = 26, s = 52, disp = 26) => {
    const mid = (n) => { const hh = TA.hhv(h, n), ll = TA.llv(l, n); return hh.map((x, i) => (x == null ? null : (x + ll[i]) / 2)); };
    const tenkan = mid(t), kijun = mid(k), b = mid(s);
    const N = c.length;
    const spanA = nulls(N + disp), spanB = nulls(N + disp);
    for (let i = 0; i < N; i++) {
      if (tenkan[i] != null && kijun[i] != null) spanA[i + disp] = (tenkan[i] + kijun[i]) / 2;
      if (b[i] != null) spanB[i + disp] = b[i];
    }
    const chikou = c.map((_, i) => (i + disp < N ? c[i + disp] : null));
    return { tenkan, kijun, spanA, spanB, chikou };
  };

  // Chỉ báo T+ kiểu MetaStock: H4 = đỉnh cao nhất 3 phiên trước, L4 = đáy thấp nhất 3 phiên trước
  TA.h4l4 = (h, l, c, n = 3) => {
    const H4 = TA.ref(TA.hhv(h, n), 1), L4 = TA.ref(TA.llv(l, n), 1);
    const line = nulls(c.length), dir = nulls(c.length); let d = 0;
    for (let i = 0; i < c.length; i++) {
      if (H4[i] == null) continue;
      if (c[i] > H4[i]) d = 1; else if (c[i] < L4[i]) d = -1;
      dir[i] = d; line[i] = d >= 0 ? L4[i] : H4[i];
    }
    return { line, dir, H4, L4 };
  };

  // Dừng lỗ động theo ATR
  TA.atrStop = (h, l, c, n = 14, mult = 3) => {
    const atr = TA.atr(h, l, c, n); const out = nulls(c.length), dir = nulls(c.length); let prev = null;
    for (let i = 0; i < c.length; i++) {
      if (atr[i] == null) continue;
      const loss = mult * atr[i]; let st;
      if (prev == null) st = c[i] - loss;
      else if (c[i] > prev && c[i - 1] > prev) st = Math.max(prev, c[i] - loss);
      else if (c[i] < prev && c[i - 1] < prev) st = Math.min(prev, c[i] + loss);
      else if (c[i] > prev) st = c[i] - loss;
      else st = c[i] + loss;
      out[i] = st; dir[i] = c[i] > st ? 1 : -1; prev = st;
    }
    return { stop: out, dir };
  };

  /* ---------- Dòng tiền MCDX (công thức công khai dựa trên RSI) ----------
   * Cá mập (banker) = 1.5*(RSI50-50), Đầu cơ (hot money) = 0.7*(RSI40-30),
   * mỗi thành phần kẹp trong [0, 20]; phần còn lại là Nhỏ lẻ. */
  TA.mcdx = (c, p = { bankerPeriod: 50, bankerBase: 50, bankerSens: 1.5, hotPeriod: 40, hotBase: 30, hotSens: 0.7 }) => {
    const clamp = (x) => (x == null ? null : Math.max(0, Math.min(20, x)));
    const rb = TA.rsi(c, p.bankerPeriod), rh = TA.rsi(c, p.hotPeriod);
    const banker = rb.map((x) => clamp(x == null ? null : p.bankerSens * (x - p.bankerBase)));
    const hot = rh.map((x) => clamp(x == null ? null : p.hotSens * (x - p.hotBase)));
    return { banker, hot };
  };
  TA.mcdxPct = (banker, hot) => {
    const b = (banker || 0) / 20 * 100, h = Math.max(hot || 0, banker || 0) / 20 * 100;
    return { banker: b, hot: Math.max(0, h - b), retail: 100 - h };
  };

  /* ---------- Điểm xoay (Pivot) từ cao/thấp/đóng cửa kỳ trước ---------- */
  TA.pivots = (H, L, C, kind = 'classic') => {
    const pp = (H + L + C) / 3, r = H - L;
    if (kind === 'fibonacci') return { pp, r1: pp + 0.382 * r, r2: pp + 0.618 * r, r3: pp + r, s1: pp - 0.382 * r, s2: pp - 0.618 * r, s3: pp - r };
    return { pp, r1: 2 * pp - L, s1: 2 * pp - H, r2: pp + r, s2: pp - r, r3: H + 2 * (pp - L), s3: L - 2 * (H - pp) };
  };

  /* ---------- ZigZag: các đỉnh/đáy đảo chiều vượt ngưỡng ----------
   * mode 'atr': ngưỡng = mult * ATR14 ; mode 'pct': ngưỡng = pct % giá */
  TA.zigzag = (h, l, { mode = 'atr', mult = 3, pct = 7 } = {}) => {
    const n = h.length; const pivots = []; if (n < 5) return { pivots, last: null };
    const atr = TA.atr(h, l, h.map((_, i) => (h[i] + l[i]) / 2), 14);
    const thr = (i, p) => (mode === 'pct' ? (p * pct) / 100 : mult * (atr[i] || (h[i] - l[i]) * 1.5));
    let trend = 0, hiI = 0, loI = 0;
    for (let i = 1; i < n; i++) {
      if (trend >= 0 && h[i] >= h[hiI]) hiI = i;
      if (trend <= 0 && l[i] <= l[loI]) loI = i;
      if (trend === 0) {
        if (h[hiI] - l[i] > thr(i, h[hiI]) && hiI < i) { pivots.push({ i: hiI, price: h[hiI], type: 'H' }); trend = -1; loI = i; }
        else if (h[i] - l[loI] > thr(i, l[loI]) && loI < i) { pivots.push({ i: loI, price: l[loI], type: 'L' }); trend = 1; hiI = i; }
      } else if (trend > 0) {
        if (h[hiI] - l[i] > thr(i, h[hiI])) { pivots.push({ i: hiI, price: h[hiI], type: 'H' }); trend = -1; loI = i; }
      } else if (h[i] - l[loI] > thr(i, l[loI])) { pivots.push({ i: loI, price: l[loI], type: 'L' }); trend = 1; hiI = i; }
    }
    const last = trend > 0 ? { i: hiI, price: h[hiI], type: 'H', tentative: true } : trend < 0 ? { i: loI, price: l[loI], type: 'L', tentative: true } : null;
    return { pivots, last };
  };

  // Đỉnh/đáy cục bộ (fractal) dùng cho phân kỳ & hỗ trợ/kháng cự
  TA.pivotPoints = (h, l, left = 3, right = 3) => {
    const highs = [], lows = [];
    for (let i = left; i < h.length - right; i++) {
      let isH = true, isL = true;
      for (let j = i - left; j <= i + right; j++) {
        if (j === i) continue;
        if (h[j] > h[i] || (j > i && h[j] === h[i])) isH = false;
        if (l[j] < l[i] || (j > i && l[j] === l[i])) isL = false;
      }
      if (isH) highs.push(i); if (isL) lows.push(i);
    }
    return { highs, lows };
  };

  // Gom các mức giá gần nhau thành vùng hỗ trợ/kháng cự
  TA.levels = (bars, { lookback = 250, tolPct = 1.5 } = {}) => {
    const s = Math.max(0, bars.length - lookback); const part = bars.slice(s);
    const { highs, lows } = TA.pivotPoints(part.map((b) => b.high), part.map((b) => b.low), 4, 4);
    const pts = [...highs.map((i) => ({ p: part[i].high, i: i + s })), ...lows.map((i) => ({ p: part[i].low, i: i + s }))].sort((a, b) => a.p - b.p);
    const clusters = [];
    for (const x of pts) {
      const c = clusters[clusters.length - 1];
      if (c && (x.p - c.min) / c.min * 100 <= tolPct) { c.pts.push(x); c.min = Math.min(c.min, x.p); }
      else clusters.push({ min: x.p, pts: [x] });
    }
    return clusters.map((c) => ({ price: c.pts.reduce((a, x) => a + x.p, 0) / c.pts.length, touches: c.pts.length, lastIdx: Math.max(...c.pts.map((x) => x.i)) }));
  };

  // Hồi quy tuyến tính đơn giản: độ dốc %/phiên
  TA.slopePct = (a, n) => {
    const s = a.slice(-n).filter((x) => x != null); if (s.length < 3) return null;
    const m = s.length; let sx = 0, sy = 0, sxy = 0, sxx = 0;
    s.forEach((y, x) => { sx += x; sy += y; sxy += x * y; sxx += x * x; });
    const b = (m * sxy - sx * sy) / (m * sxx - sx * sx);
    return (b / (sy / m)) * 100;
  };

  // Ngày phân phối của chỉ số theo O'Neil: giảm ≥ 0,2% với khối lượng cao hơn phiên trước, chỉ tính trong 25 phiên
  // gần nhất và hết hiệu lực khi chỉ số đã đóng cửa cao hơn ngày đó ≥ 5% (trả về mảng số ngày phân phối còn hiệu lực)
  TA.distDays = (c, v, win = 25, expire = 5) => {
    const n = c.length; const out = new Array(n).fill(null);
    const isD = c.map((x, i) => i > 0 && x < c[i - 1] * 0.998 && v[i] > v[i - 1]);
    for (let i = 1; i < n; i++) {
      let s = 0, hi = -Infinity;
      for (let j = i; j > Math.max(0, i - win); j--) { if (isD[j] && hi < c[j] * (1 + expire / 100)) s++; hi = Math.max(hi, c[j]); }
      out[i] = s;
    }
    return out;
  };

  window.TA = TA;
})();
