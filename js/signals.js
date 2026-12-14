/* =====================================================================
 * ROBOT TÍN HIỆU MUA / BÁN  (tự viết, có thể chỉnh tham số & điều kiện)
 * ---------------------------------------------------------------------
 * Mỗi chiến lược có: id, tên, mô tả, tham số mặc định và hàm run(bars, p)
 * trả về danh sách sự kiện { i: chỉ số nến, type: 'buy'|'sell'|'bull'|'bear', label }.
 * Muốn thêm robot mới: thêm 1 phần tử vào mảng STRATEGIES bên dưới.
 * Lưu ý: đây là công cụ tham khảo kỹ thuật, không phải khuyến nghị đầu tư.
 * ===================================================================== */
(function () {
  const col = (bars) => ({
    o: bars.map((b) => b.open), h: bars.map((b) => b.high), l: bars.map((b) => b.low),
    c: bars.map((b) => b.close), v: bars.map((b) => b.volume),
  });

  // Chuyển chuỗi điều kiện "đang nắm giữ / không" thành sự kiện mua-bán
  function stateMachine(n, isBuy, isSell, labelBuy, labelSell) {
    const ev = []; let pos = false;
    for (let i = 1; i < n; i++) {
      if (!pos && isBuy(i)) { ev.push({ i, type: 'buy', label: labelBuy }); pos = true; }
      else if (pos && isSell(i)) { ev.push({ i, type: 'sell', label: labelSell }); pos = false; }
    }
    return ev;
  }

  // Phân kỳ giữa giá và một dao động (RSI/MACD)
  function divergence(bars, osc, { left = 4, right = 2, maxSpan = 65, minSpan = 5, name = '' }) {
    const { h, l } = col(bars);
    const { highs, lows } = TA.pivotPoints(h, l, left, right);
    const ev = [];
    for (let k = 1; k < lows.length; k++) {
      const a = lows[k - 1], b = lows[k];
      if (b - a > maxSpan || b - a < minSpan || osc[a] == null || osc[b] == null) continue;
      if (l[b] < l[a] && osc[b] > osc[a]) ev.push({ i: b + right, at: b, from: a, type: 'bull', label: 'PK+ ' + name });
    }
    for (let k = 1; k < highs.length; k++) {
      const a = highs[k - 1], b = highs[k];
      if (b - a > maxSpan || b - a < minSpan || osc[a] == null || osc[b] == null) continue;
      if (h[b] > h[a] && osc[b] < osc[a]) ev.push({ i: b + right, at: b, from: a, type: 'bear', label: 'PK− ' + name });
    }
    return ev.filter((e) => e.i < bars.length).sort((x, y) => x.i - y.i);
  }

  // Điều kiện Robot T+ (dùng chung cho biểu đồ, tài khoản Robot và cảnh báo)
  //  MUA: MACD trên đường tín hiệu + giá đóng cửa trên SMA20 + nến tăng + khối lượng ≥ rvol × TB N phiên trước
  //  BÁN: MACD dưới đường tín hiệu + giá đóng cửa dưới SMA20
  const TPLUS_DEF = { fast: 12, slow: 26, signal: 9, ma: 20, rvol: 0.85, volLen: 20, minHold: 2 };
  function tplusConds(bars, p0) {
    const p = { ...TPLUS_DEF, ...(p0 || {}) };
    const { o, c, v } = col(bars); const m = TA.macd(c, p.fast, p.slow, p.signal); const ma = TA.sma(c, p.ma); const va = TA.sma(v, p.volLen);
    const rv = (i) => (i > 0 && va[i - 1] ? v[i] / va[i - 1] : null);
    const ok = (i) => m.macd[i] != null && m.signal[i] != null && ma[i] != null;
    return {
      rv,
      buy: (i) => ok(i) && m.macd[i] > m.signal[i] && c[i] > ma[i] && c[i] > o[i] && (!(p.rvol > 0) || (rv(i) != null && rv(i) >= p.rvol)),
      sell: (i) => ok(i) && m.macd[i] < m.signal[i] && c[i] < ma[i],
    };
  }

  const STRATEGIES = [
    {
      id: 'tplus', name: 'Robot T+', short: 'T+', button: 'Robot T+',
      desc: 'Lướt sóng T+ theo xu hướng: MUA khi MACD (12,26,9) nằm trên đường tín hiệu, giá đóng cửa trên SMA20, nến tăng và khối lượng ≥ 0,85 lần trung bình 20 phiên trước (RVOL ≥ 0,85). BÁN khi MACD dưới đường tín hiệu và giá thủng SMA20. Kỷ luật T+2: tín hiệu bán xuất hiện trước khi hàng về thì bán ngay phiên hàng về (T+2).',
      params: { ...TPLUS_DEF },
      schema: [{ k: 'fast', label: 'MACD nhanh' }, { k: 'slow', label: 'MACD chậm' }, { k: 'signal', label: 'Đường tín hiệu' }, { k: 'ma', label: 'Kỳ SMA' },
        { k: 'rvol', label: 'Khối lượng tối thiểu (× TB)', step: 0.05 }, { k: 'volLen', label: 'Số phiên TB khối lượng' }, { k: 'minHold', label: 'Giữ tối thiểu (phiên, T+2)' }],
      run(bars, p) {
        const T = tplusConds(bars, p); const hold = p.minHold ?? 2; const ev = []; let pos = -1, want = false;
        for (let i = 1; i < bars.length; i++) {
          if (pos < 0) { if (T.buy(i)) { ev.push({ i, type: 'buy', label: 'MUA (T+)' }); pos = i; want = false; } continue; }
          if (T.sell(i)) want = true;
          if (want && i - pos >= hold) { ev.push({ i, type: 'sell', label: 'BÁN (T+)' }); pos = -1; want = false; }
        }
        return ev;
      },
    },
    {
      id: 'expert', name: 'Mẫu hình chuyên gia', short: 'Chuyên gia', button: 'Chuyên gia',
      desc: "Đánh dấu các mẫu hình của chuyên gia khi vừa xuất hiện: tròn xanh dưới nến = MUA sớm (PP pocket pivot, BO phá nền, VCP, PB chỉnh về EMA21, R2 RSI(2), SQ squeeze, SP spring, 52W, S2, GC); tròn cam trên nến = BÁN/PHÂN PHỐI (PPh phiên phân phối, CH churning, CL climax, M50 thủng MA50, UT upthrust, OBV phân kỳ, FB phá nền thất bại, DX). Xác suất của từng mẫu xem ở Rà soát.",
      params: {}, schema: [],
      run(bars) { return window.Setups ? Setups.chartEvents(bars) : []; },
    },
    {
      id: 'robot1', name: 'Robot 1 — Giao cắt DEMA', short: 'R1', button: 'ROBOT 1',
      desc: 'Đường DEMA nhanh cắt lên DEMA chậm → MUA; cắt xuống → BÁN. DEMA phản ứng nhanh hơn EMA nên ít trễ.',
      params: { fast: 9, slow: 21 },
      schema: [{ k: 'fast', label: 'DEMA nhanh' }, { k: 'slow', label: 'DEMA chậm' }],
      run(bars, p) {
        const { c } = col(bars); const f = TA.dema(c, p.fast), s = TA.dema(c, p.slow);
        const ok = (i) => f[i] != null && s[i] != null && f[i - 1] != null && s[i - 1] != null;
        return stateMachine(bars.length,
          (i) => ok(i) && f[i] > s[i] && f[i - 1] <= s[i - 1],
          (i) => ok(i) && f[i] < s[i] && f[i - 1] >= s[i - 1],
          'MUA R1', 'BÁN R1');
      },
    },
    {
      id: 'robot2', name: 'Robot 2 — Phá đỉnh/đáy N phiên', short: 'R2', button: 'ROBOT 2',
      desc: 'Giá đóng cửa vượt đỉnh cao nhất N phiên trước → MUA; thủng đáy thấp nhất N phiên trước → BÁN.',
      params: { n: 5 },
      schema: [{ k: 'n', label: 'Số phiên' }],
      run(bars, p) {
        const { h, l, c } = col(bars); const hh = TA.ref(TA.hhv(h, p.n), 1), ll = TA.ref(TA.llv(l, p.n), 1);
        return stateMachine(bars.length, (i) => hh[i] != null && c[i] > hh[i], (i) => ll[i] != null && c[i] < ll[i], 'MUA R2', 'BÁN R2');
      },
    },
    {
      id: 'divmacd', name: 'Phân kỳ MACD', short: 'PK MACD', button: 'Phân kỳ MACD',
      desc: 'Giá tạo đáy thấp hơn nhưng MACD tạo đáy cao hơn → phân kỳ dương (PK+). Ngược lại ở đỉnh → phân kỳ âm (PK−).',
      params: { left: 5, right: 2, maxSpan: 65 },
      schema: [{ k: 'left', label: 'Số nến xác định đỉnh/đáy' }, { k: 'right', label: 'Số nến xác nhận' }, { k: 'maxSpan', label: 'Khoảng cách tối đa (nến)' }],
      run(bars, p) { const m = TA.macd(col(bars).c); return divergence(bars, m.macd, { ...p, name: 'MACD' }); },
    },
    {
      id: 'divrsi', name: 'Phân kỳ RSI', short: 'PK RSI', button: 'Phân kỳ RSI',
      desc: 'So sánh đáy/đỉnh của giá với RSI(14) để tìm phân kỳ dương/âm báo hiệu khả năng đảo chiều.',
      params: { left: 4, right: 2, maxSpan: 65, period: 14 },
      schema: [{ k: 'period', label: 'Kỳ RSI' }, { k: 'left', label: 'Số nến xác định đỉnh/đáy' }, { k: 'right', label: 'Số nến xác nhận' }, { k: 'maxSpan', label: 'Khoảng cách tối đa (nến)' }],
      run(bars, p) { return divergence(bars, TA.rsi(col(bars).c, p.period), { ...p, name: 'RSI' }); },
    },
    {
      id: 'cross', name: 'Cắt MA (giao cắt vàng / tử thần)', short: 'Cắt MA', button: null,
      desc: 'Đánh dấu điểm SMA ngắn cắt lên SMA dài (giao cắt vàng) và cắt xuống (giao cắt tử thần).',
      params: { fast: 20, slow: 50 },
      schema: [{ k: 'fast', label: 'SMA ngắn' }, { k: 'slow', label: 'SMA dài' }],
      run(bars, p) {
        const { c } = col(bars); const f = TA.sma(c, p.fast), s = TA.sma(c, p.slow); const ev = [];
        for (let i = 1; i < c.length; i++) {
          if ([f[i], s[i], f[i - 1], s[i - 1]].some((x) => x == null)) continue;
          if (f[i] > s[i] && f[i - 1] <= s[i - 1]) ev.push({ i, type: 'bull', label: `Cắt vàng ${p.fast}/${p.slow}`, cross: true });
          if (f[i] < s[i] && f[i - 1] >= s[i - 1]) ev.push({ i, type: 'bear', label: `Cắt tử thần ${p.fast}/${p.slow}`, cross: true });
        }
        return ev;
      },
    },
  ];

  // Kiểm định lịch sử: mua ở giá đóng cửa nến MUA, bán ở nến BÁN kế tiếp.
  // opts: { fee: % phí mỗi chiều, tax: % thuế khi bán, minHold: số nến tối thiểu (T+2) }
  function backtest(bars, events, opts = {}) {
    const fee = (opts.fee || 0) / 100, tax = (opts.tax || 0) / 100, minHold = opts.minHold || 0;
    const net = (buy, sell) => ((sell * (1 - fee - tax)) / (buy * (1 + fee)) - 1) * 100;
    // Tín hiệu ở giá đóng cửa phiên i -> khớp ở giá MỞ CỬA phiên i+1; chưa đủ T+2 thì bán muộn hơn
    const px = (k) => (bars[k + 1] ? bars[k + 1].open || bars[k].close : bars[k].close);
    const trades = []; let open = null;
    for (const e of events) {
      if (e.type === 'buy' && !open) { if (e.i < bars.length - 1) open = e; }
      else if (e.type === 'sell' && open) {
        const j = Math.min(bars.length - 1, Math.max(e.i, open.i + 1 + minHold - 1));
        trades.push({ in: open.i, out: j, ret: net(px(open.i), px(j)), bars: j - open.i }); open = null;
      }
    }
    let current = null;
    if (open) current = { in: open.i, ret: net(px(open.i), bars[bars.length - 1].close), bars: bars.length - 1 - open.i };
    const wins = trades.filter((t) => t.ret > 0).length;
    const total = trades.reduce((a, t) => a * (1 + t.ret / 100), 1);
    return {
      trades, current, count: trades.length,
      winRate: trades.length ? (wins / trades.length) * 100 : null,
      avg: trades.length ? trades.reduce((a, t) => a + t.ret, 0) / trades.length : null,
      total: (total - 1) * 100,
      best: trades.length ? Math.max(...trades.map((t) => t.ret)) : null,
      worst: trades.length ? Math.min(...trades.map((t) => t.ret)) : null,
      avgBars: trades.length ? trades.reduce((a, t) => a + t.bars, 0) / trades.length : null,
    };
  }

  window.Signals = {
    list: STRATEGIES,
    get: (id) => STRATEGIES.find((s) => s.id === id),
    run(id, bars, params) {
      const s = STRATEGIES.find((x) => x.id === id); if (!s || bars.length < 30) return [];
      try { return s.run(bars, { ...s.params, ...(params || {}) }); } catch (e) { console.error('Signal', id, e); return []; }
    },
    backtest,
    // trạng thái Robot T+ ở nến cuối: { buy, prev (nến trước cũng MUA), sell, rvol }
    tplusConds,
    tplusLast(bars, p) {
      const n = bars.length; if (n < 40) return { buy: false, prev: false, sell: false, rvol: null };
      const T = tplusConds(bars, p); return { buy: T.buy(n - 1), prev: T.buy(n - 2), sell: T.sell(n - 1), rvol: T.rv(n - 1) };
    },
  };
})();
