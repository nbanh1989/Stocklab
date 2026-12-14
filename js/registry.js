/* =====================================================================
 * DANH MỤC CHỈ BÁO  —  khai báo cách vẽ từng chỉ báo lên biểu đồ
 * ---------------------------------------------------------------------
 * Mỗi chỉ báo là 1 object:
 *   id, short (nhãn ngắn), name, cat (nhóm), desc (mô tả)
 *   place:   'overlay' (vẽ đè lên khung giá) | 'pane' (khung riêng bên dưới)
 *   height:  độ cao mặc định của khung riêng (px)
 *   format:  'price' | 'vol' | 'num' — cách hiển thị số trên trục giá
 *   defaults: tham số mặc định ; schema: danh sách tham số cho hộp Cài đặt
 *   title(p): tên hiển thị ; compute(ctx, p, extra) -> { series, lines }
 *     series: [{ key, kind: 'line'|'hist'|'area', values: [...], colors?: [...], color, width, style, label }]
 *     lines:  [{ price, color, title, style }]  (đường ngang cố định, vd RSI 30/70)
 *   load(symbol) (tuỳ chọn): tải thêm dữ liệu (vd P/E lịch sử) trước khi tính
 *
 * THÊM CHỈ BÁO MỚI: sao chép một mục có sẵn (vd 'rsi'), đổi id/tên/công thức.
 * ===================================================================== */
(function () {
  const C = () => window.APP_CONFIG.colors;
  const CATS = {
    trend: { label: 'Xu hướng', icon: '📈' },
    osc: { label: 'Dao động', icon: '📊' },
    flow: { label: 'Dòng tiền & Vol', icon: '🌊' },
    measure: { label: 'Đo lường', icon: '📐' },
    valuation: { label: 'Định giá', icon: '💰' },
    robot: { label: 'Tín hiệu Robot', icon: '⚡' },
  };

  const line = (key, values, color, extra = {}) => ({ key, kind: 'line', values, color, width: 1.5, ...extra });
  const num = (v, d = 2) => U.num(v, d);

  // Dải trung bình ±1/±2 độ lệch chuẩn cho P/E, P/B
  function bandSeries(vals, color) {
    const v = vals.filter((x) => x != null);
    if (!v.length) return { series: [line('v', vals, color, { width: 2 })], stats: null };
    const mean = v.reduce((a, x) => a + x, 0) / v.length;
    const sd = Math.sqrt(v.reduce((a, x) => a + (x - mean) ** 2, 0) / v.length);
    const flat = (x) => vals.map((y) => (y == null ? null : x));
    return {
      stats: { mean, sd },
      series: [
        line('p2', flat(mean + 2 * sd), 'rgba(239,68,68,.55)', { style: 2, width: 1, label: '+2σ', hideLegend: true }),
        line('p1', flat(mean + sd), 'rgba(245,158,11,.55)', { style: 2, width: 1, label: '+1σ', hideLegend: true }),
        line('m', flat(mean), 'rgba(148,163,184,.8)', { style: 1, width: 1, label: 'TB' }),
        line('m1', flat(mean - sd), 'rgba(245,158,11,.55)', { style: 2, width: 1, label: '−1σ', hideLegend: true }),
        line('m2', flat(mean - 2 * sd), 'rgba(16,185,129,.55)', { style: 2, width: 1, label: '−2σ', hideLegend: true }),
        line('v', vals, color, { width: 2, label: 'Hiện tại' }),
      ],
    };
  }
  // Ghép dữ liệu ngày (P/E...) vào từng nến
  function alignDaily(bars, hist) {
    const out = new Array(bars.length).fill(null); let j = -1;
    for (let i = 0; i < bars.length; i++) {
      const t = bars[i].time - (bars[i].time % 86400) + 86399;
      while (j + 1 < hist.length && hist[j + 1].time <= t) j++;
      if (j >= 0 && bars[i].time - hist[j].time < 40 * 86400) out[i] = hist[j].value;
    }
    return out;
  }
  const ratioCache = {};
  const loadRatio = (code) => async (symbol) => {
    const k = symbol + code;
    if (!ratioCache[k]) ratioCache[k] = DataAPI.ratioHistory(symbol, code).catch(() => []);
    return ratioCache[k];
  };

  const LIST = [
    {
      id: 'consensus', short: 'HĐ', cat: 'robot', place: 'pane', height: 95, format: 'num',
      name: 'Điểm đồng thuận Hội đồng Agent (NH · TH · DH)',
      desc: 'Điểm 0–100 của 3 kỳ hạn theo thời gian (khung D). Đường cắt lên vùng xanh là điểm mua, rơi xuống vùng đỏ là điểm bán.',
      defaults: { short: 1, medium: 1, long: 1 },
      schema: [{ k: 'short', label: 'Hiện ngắn hạn (1 = có, 0 = không)' }, { k: 'medium', label: 'Hiện trung hạn (1/0)' }, { k: 'long', label: 'Hiện dài hạn (1/0)' }],
      title: () => 'Hội đồng Agent (0–100)',
      compute: (ctx, p) => {
        const A = window.App; const d = A && A.decision;
        if (!d || ctx.res !== 'D' || !A.extra || !A.extra.daily || A.extra.daily.length !== ctx.bars.length) return { series: [], note: ctx.res !== 'D' ? 'chỉ hiển thị ở khung D' : 'đang tính…' };
        // ngưỡng mua/bán theo kỳ hạn đang vẽ kế hoạch (mặc định hoặc đã tối ưu)
        const hp = d.horizons[A.state && A.state.plan] || d.horizons.medium || Object.values(d.horizons)[0];
        const buyL = Math.round((hp.entry + 100) / 2), sellL = Math.round((hp.exit + 100) / 2);
        return {
          series: Object.values(d.horizons).filter((h) => +p[h.key] !== 0 && h.series).map((h) => line(h.key, h.series.map((v) => (v == null ? null : (v + 100) / 2)), h.color, { label: h.abbr, width: h.key === 'medium' ? 2 : 1.3 })),
          lines: [{ price: buyL, color: 'rgba(0,192,96,.55)', style: 2 }, { price: 50, color: 'rgba(148,163,184,.3)', style: 1 }, { price: sellL, color: 'rgba(239,68,68,.55)', style: 2 }],
          range: [0, 100], note: `${hp.abbr}: ≥${buyL} mua · ≤${sellL} bán`,
        };
      },
    },
    /* ============ XU HƯỚNG (vẽ đè lên giá) ============ */
    {
      id: 'ma', short: 'MA', cat: 'trend', place: 'overlay',
      name: 'Đường trung bình động MA (tùy chỉnh kỳ, loại SMA/EMA/WMA)',
      desc: 'Bật 1 hay nhiều đường MA và đổi loại/kỳ tùy ý. Giá nằm trên MA thường là xu hướng tăng.',
      defaults: { lines: [{ type: 'SMA', period: 20, color: '#f59e0b' }, { type: 'SMA', period: 50, color: '#38bdf8' }, { type: 'SMA', period: 200, color: '#c084fc' }] },
      special: 'ma',
      title: (p) => 'MA ' + p.lines.map((l) => l.type + l.period).join(', '),
      compute: (ctx, p) => ({ series: p.lines.map((l, k) => line('ma' + k, TA.ma(l.type, ctx.c, +l.period), l.color, { label: l.type + l.period })) }),
    },
    {
      id: 'ema', short: 'EMA', cat: 'trend', place: 'overlay',
      name: 'Đường trung bình hàm mũ (EMA 9, 21, 50, 200)',
      desc: 'Phản ứng nhạy hơn với biến động giá gần nhất. Phổ biến cho lướt sóng T+.',
      defaults: { p1: 9, p2: 21, p3: 50, p4: 200 },
      schema: [{ k: 'p1', label: 'EMA 1' }, { k: 'p2', label: 'EMA 2' }, { k: 'p3', label: 'EMA 3' }, { k: 'p4', label: 'EMA 4' }],
      title: (p) => `EMA ${p.p1}, ${p.p2}, ${p.p3}, ${p.p4}`,
      compute: (ctx, p) => ({ series: ['p1', 'p2', 'p3', 'p4'].map((k, j) => line(k, TA.ema(ctx.c, +p[k]), ['#fde047', '#fb7185', '#60a5fa', '#e879f9'][j], { label: 'EMA' + p[k], width: 1 })) }),
    },
    {
      id: 'ichimoku', short: 'ICHI', cat: 'trend', place: 'overlay',
      name: 'Mây Ichimoku Kinko Hyo (9, 26, 52)',
      desc: 'Xác định vùng hỗ trợ/kháng cự mây Kumo, Tenkan, Kijun và xu hướng. Mây được chiếu tới 26 phiên tương lai.',
      defaults: { t: 9, k: 26, s: 52 },
      schema: [{ k: 't', label: 'Tenkan' }, { k: 'k', label: 'Kijun' }, { k: 's', label: 'Senkou B' }],
      title: (p) => `Ichimoku (${p.t}, ${p.k}, ${p.s})`,
      compute: (ctx, p) => {
        const r = TA.ichimoku(ctx.h, ctx.l, ctx.c, +p.t, +p.k, +p.s, +p.k);
        return { series: [
          line('ten', r.tenkan, '#38bdf8', { width: 1, label: 'Tenkan' }),
          line('kij', r.kijun, '#f43f5e', { width: 1, label: 'Kijun' }),
          line('sa', r.spanA, 'rgba(34,197,94,.75)', { width: 1, label: 'Span A' }),
          line('sb', r.spanB, 'rgba(239,68,68,.75)', { width: 1, label: 'Span B' }),
          line('chi', r.chikou, 'rgba(167,139,250,.6)', { width: 1, label: 'Chikou', style: 2 }),
        ] };
      },
    },
    {
      id: 'bb', short: 'BB', cat: 'measure', place: 'overlay',
      name: 'Dải băng Bollinger Bands (20, 2)',
      desc: 'Đo độ biến động; dải co thắt (Bollinger Squeeze) thường xuất hiện trước khi giá bùng nổ.',
      defaults: { n: 20, k: 2 },
      schema: [{ k: 'n', label: 'Kỳ' }, { k: 'k', label: 'Số độ lệch chuẩn', step: 0.1 }],
      title: (p) => `BB (${p.n}, ${p.k})`,
      compute: (ctx, p) => {
        const r = TA.bollinger(ctx.c, +p.n, +p.k);
        return { series: [
          line('u', r.upper, 'rgba(56,189,248,.8)', { width: 1, label: 'BB trên' }),
          line('m', r.mid, 'rgba(148,163,184,.7)', { width: 1, style: 2, label: 'BB giữa' }),
          line('l', r.lower, 'rgba(56,189,248,.8)', { width: 1, label: 'BB dưới' }),
        ] };
      },
    },
    {
      id: 'tline', short: 'T+', cat: 'trend', place: 'overlay',
      name: 'Chỉ báo T+ (MetaStock H4/L4)',
      desc: 'Đường xu hướng lướt sóng dựa trên đỉnh cao nhất (H4) và đáy thấp nhất (L4) của 3 phiên trước. Xanh = đang tăng, đỏ = đang giảm.',
      defaults: { n: 3 },
      schema: [{ k: 'n', label: 'Số phiên' }],
      title: (p) => `T+ H4/L4 (${p.n})`,
      compute: (ctx, p) => {
        const r = TA.h4l4(ctx.h, ctx.l, ctx.c, +p.n);
        return { series: [{ key: 't', kind: 'line', values: r.line, colors: r.dir.map((d) => (d > 0 ? C().up : d < 0 ? C().down : null)), color: C().up, width: 2, label: 'T+', lineType: 1 }] };
      },
    },
    {
      id: 'sar', short: 'SAR', cat: 'trend', place: 'overlay',
      name: 'Parabolic SAR (0.02, 0.2)',
      desc: 'Xác định điểm đảo chiều xu hướng và mức dừng lỗ kéo theo khi cổ phiếu chạy sóng.',
      defaults: { step: 0.02, max: 0.2 },
      schema: [{ k: 'step', label: 'Bước', step: 0.01 }, { k: 'max', label: 'Tối đa', step: 0.01 }],
      title: (p) => `SAR (${p.step}, ${p.max})`,
      compute: (ctx, p) => {
        const s = TA.sar(ctx.h, ctx.l, +p.step, +p.max);
        return { series: [{ key: 's', kind: 'line', values: s, colors: s.map((x, i) => (x == null ? null : x < ctx.c[i] ? C().up : C().down)), color: '#e2e8f0', width: 1, label: 'SAR', dots: true }] };
      },
    },
    {
      id: 'atrstop', short: 'ATR Stop', cat: 'trend', place: 'overlay',
      name: 'Trailing Stop ATR (dừng lỗ theo biến động)',
      desc: 'Đường dừng lỗ bám theo giá, cách giá (Hệ số × ATR). Giá đóng cửa thủng đường này là tín hiệu thoát hàng.',
      defaults: { n: 14, mult: 3 },
      schema: [{ k: 'n', label: 'Kỳ ATR' }, { k: 'mult', label: 'Hệ số', step: 0.1 }],
      title: (p) => `ATR Stop (${p.n}, ${p.mult})`,
      compute: (ctx, p) => {
        const r = TA.atrStop(ctx.h, ctx.l, ctx.c, +p.n, +p.mult);
        return { series: [{ key: 's', kind: 'line', values: r.stop, colors: r.dir.map((d) => (d > 0 ? C().up : C().down)), color: C().up, width: 1.5, style: 2, label: 'ATR Stop' }] };
      },
    },
    {
      id: 'zigzag', short: 'ZZ', cat: 'measure', place: 'overlay',
      name: 'Sóng ZigZag & hỗ trợ/kháng cự tự động (nút "Mẫu hình")',
      desc: 'Nối các đỉnh/đáy đảo chiều vượt ngưỡng (Hệ số × ATR) và kẻ các vùng hỗ trợ/kháng cự gần giá nhất.',
      defaults: { mult: 3, levels: 3 },
      schema: [{ k: 'mult', label: 'Ngưỡng (× ATR)', step: 0.5 }, { k: 'levels', label: 'Số mức HT/KC mỗi phía' }],
      title: (p) => `ZigZag (${p.mult}×ATR)`,
      compute: (ctx, p) => {
        const z = TA.zigzag(ctx.h, ctx.l, { mult: +p.mult });
        const vals = new Array(ctx.c.length).fill(null);
        const pts = [...z.pivots, ...(z.last ? [z.last] : [])];
        for (let k = 1; k < pts.length; k++) {
          const a = pts[k - 1], b = pts[k];
          for (let i = a.i; i <= b.i; i++) vals[i] = a.price + ((b.price - a.price) * (i - a.i)) / (b.i - a.i || 1);
        }
        const price = ctx.c[ctx.c.length - 1];
        const lv = TA.levels(ctx.bars, { lookback: 300, tolPct: 1.5 });
        const res = lv.filter((x) => x.price > price * 1.003).sort((a, b) => a.price - b.price).slice(0, +p.levels);
        const sup = lv.filter((x) => x.price < price * 0.997).sort((a, b) => b.price - a.price).slice(0, +p.levels);
        return {
          series: [line('zz', vals, '#facc15', { width: 1.5, style: 0, label: 'ZigZag' })],
          lines: [...res.map((x) => ({ price: x.price, color: 'rgba(239,68,68,.7)', title: `KC (${x.touches})`, style: 2 })),
            ...sup.map((x) => ({ price: x.price, color: 'rgba(16,185,129,.7)', title: `HT (${x.touches})`, style: 2 }))],
        };
      },
    },

    /* ============ KHUNG RIÊNG ============ */
    {
      id: 'vol', short: 'VOL', cat: 'flow', place: 'pane', height: 90, format: 'vol',
      name: 'Khối lượng giao dịch & MA20 Vol',
      desc: 'Khối lượng khớp lệnh so với trung bình 20 phiên để phát hiện phiên bùng nổ thanh khoản.',
      defaults: { ma: 20 },
      schema: [{ k: 'ma', label: 'Kỳ MA khối lượng' }],
      title: (p) => `Khối lượng (MA${p.ma})`,
      compute: (ctx, p) => ({ series: [
        { key: 'v', kind: 'hist', values: ctx.v, colors: ctx.c.map((x, i) => (x >= ctx.o[i] ? 'rgba(0,192,96,.55)' : 'rgba(239,68,68,.55)')), label: 'KL', fmt: 'vol' },
        line('m', TA.sma(ctx.v, +p.ma), '#f59e0b', { width: 1.5, label: 'MA' + p.ma, fmt: 'vol' }),
      ] }),
    },
    {
      id: 'mcdx', short: 'MCDX', cat: 'flow', place: 'pane', height: 80, format: 'num',
      name: 'MCDX — Dòng tiền Cá mập / Đầu cơ / Nhỏ lẻ',
      desc: 'Tách 3 dòng tiền từ RSI nhiều kỳ: Cá mập (đỏ), Đầu cơ (vàng), Nhỏ lẻ (xanh). Cột đỏ cao dần cho thấy tay to đang gom.',
      defaults: { bankerPeriod: 50, bankerBase: 50, bankerSens: 1.5, hotPeriod: 40, hotBase: 30, hotSens: 0.7 },
      schema: [{ k: 'bankerPeriod', label: 'Kỳ RSI cá mập' }, { k: 'bankerBase', label: 'Mốc cá mập' }, { k: 'bankerSens', label: 'Độ nhạy cá mập', step: 0.1 },
        { k: 'hotPeriod', label: 'Kỳ RSI đầu cơ' }, { k: 'hotBase', label: 'Mốc đầu cơ' }, { k: 'hotSens', label: 'Độ nhạy đầu cơ', step: 0.1 }],
      title: () => 'MCDX',
      compute: (ctx, p) => {
        const r = TA.mcdx(ctx.c, Object.fromEntries(Object.entries(p).map(([k, v]) => [k, +v])));
        return { series: [
          { key: 'r', kind: 'hist', values: r.hot.map((x) => (x == null ? null : 20)), color: 'rgba(16,185,129,.75)', label: 'Nhỏ lẻ' },
          { key: 'h', kind: 'hist', values: r.hot, color: 'rgba(250,204,21,.9)', label: 'Đầu cơ' },
          { key: 'b', kind: 'hist', values: r.banker, color: 'rgba(239,68,68,.95)', label: 'Cá mập' },
        ], legend: (i) => {
          const q = TA.mcdxPct(r.banker[i], r.hot[i]);
          return [{ t: 'Cá mập: ' + num(q.banker, 0) + '%', c: '#ef4444' }, { t: 'Đầu cơ: ' + num(q.hot, 0) + '%', c: '#facc15' }, { t: 'Nhỏ lẻ: ' + num(q.retail, 0) + '%', c: '#10b981' }];
        } };
      },
    },
    {
      id: 'macd', short: 'MACD', cat: 'osc', place: 'pane', height: 110, format: 'num',
      name: 'MACD — Phân kỳ hội tụ trung bình động (12, 26, 9)',
      desc: 'Chỉ báo động lượng: MACD cắt lên đường tín hiệu là tín hiệu tích cực; phân kỳ đỉnh/đáy báo đảo chiều.',
      defaults: { fast: 12, slow: 26, signal: 9 },
      schema: [{ k: 'fast', label: 'Nhanh' }, { k: 'slow', label: 'Chậm' }, { k: 'signal', label: 'Tín hiệu' }],
      title: (p) => `MACD (${p.fast}, ${p.slow}, ${p.signal})`,
      compute: (ctx, p) => {
        const r = TA.macd(ctx.c, +p.fast, +p.slow, +p.signal);
        return { series: [
          { key: 'h', kind: 'hist', values: r.hist, colors: r.hist.map((x, i) => (x == null ? null : x >= 0 ? (i && x < r.hist[i - 1] ? 'rgba(0,192,96,.45)' : 'rgba(0,192,96,.85)') : (i && x > r.hist[i - 1] ? 'rgba(239,68,68,.45)' : 'rgba(239,68,68,.85)'))), label: 'Hist' },
          line('m', r.macd, '#38bdf8', { label: 'MACD' }),
          line('s', r.signal, '#f59e0b', { label: 'Signal' }),
        ], lines: [{ price: 0, color: 'rgba(148,163,184,.35)', style: 1 }] };
      },
    },
    {
      id: 'rsi', short: 'RSI', cat: 'osc', place: 'pane', height: 100, format: 'num',
      name: 'RSI — Chỉ số sức mạnh tương đối (14)',
      desc: 'Đo quán tính giá: trên 70 là quá mua, dưới 30 là quá bán; dùng kèm phân kỳ.',
      defaults: { n: 14, ob: 70, os: 30 },
      schema: [{ k: 'n', label: 'Kỳ' }, { k: 'ob', label: 'Ngưỡng quá mua' }, { k: 'os', label: 'Ngưỡng quá bán' }],
      title: (p) => `RSI (${p.n})`,
      compute: (ctx, p) => ({
        series: [line('r', TA.rsi(ctx.c, +p.n), '#a78bfa', { width: 1.6, label: 'RSI' })],
        lines: [{ price: +p.ob, color: 'rgba(239,68,68,.55)', style: 2 }, { price: 50, color: 'rgba(148,163,184,.3)', style: 1 }, { price: +p.os, color: 'rgba(16,185,129,.55)', style: 2 }],
        range: [0, 100], note: `(${p.os} - ${p.ob} Zone)`,
      }),
    },
    {
      id: 'stoch', short: 'STOCH', cat: 'osc', place: 'pane', height: 100, format: 'num',
      name: 'Stochastic %K, %D (14, 3, 3)',
      desc: 'So sánh giá đóng cửa với biên độ giá; cho tín hiệu đảo chiều sớm trong các nhịp điều chỉnh ngắn.',
      defaults: { k: 14, sk: 3, sd: 3 },
      schema: [{ k: 'k', label: '%K' }, { k: 'sk', label: 'Làm mượt %K' }, { k: 'sd', label: '%D' }],
      title: (p) => `Stochastic (${p.k}, ${p.sk}, ${p.sd})`,
      compute: (ctx, p) => {
        const r = TA.stoch(ctx.h, ctx.l, ctx.c, +p.k, +p.sk, +p.sd);
        return { series: [line('k', r.k, '#38bdf8', { label: '%K' }), line('d', r.d, '#f59e0b', { label: '%D' })],
          lines: [{ price: 80, color: 'rgba(239,68,68,.5)', style: 2 }, { price: 20, color: 'rgba(16,185,129,.5)', style: 2 }], range: [0, 100] };
      },
    },
    {
      id: 'mfi', short: 'MFI', cat: 'flow', place: 'pane', height: 100, format: 'num',
      name: 'MFI — Chỉ số dòng tiền (14)',
      desc: 'RSI có trọng số khối lượng, đo áp lực dòng tiền vào/ra. Trên 80 quá mua, dưới 20 quá bán.',
      defaults: { n: 14 },
      schema: [{ k: 'n', label: 'Kỳ' }],
      title: (p) => `MFI (${p.n})`,
      compute: (ctx, p) => ({ series: [line('m', TA.mfi(ctx.h, ctx.l, ctx.c, ctx.v, +p.n), '#2dd4bf', { label: 'MFI' })],
        lines: [{ price: 80, color: 'rgba(239,68,68,.5)', style: 2 }, { price: 20, color: 'rgba(16,185,129,.5)', style: 2 }], range: [0, 100] }),
    },
    {
      id: 'obv', short: 'OBV', cat: 'flow', place: 'pane', height: 90, format: 'vol',
      name: 'OBV — Khối lượng cân bằng',
      desc: 'Cộng dồn khối lượng theo chiều tăng/giảm của giá để phát hiện gom hàng âm thầm.',
      defaults: { ma: 20 },
      schema: [{ k: 'ma', label: 'Kỳ MA của OBV' }],
      title: () => 'OBV',
      compute: (ctx, p) => { const o = TA.obv(ctx.c, ctx.v); return { series: [line('o', o, '#60a5fa', { label: 'OBV', fmt: 'vol' }), line('m', TA.sma(o, +p.ma), '#f59e0b', { width: 1, label: 'MA' + p.ma, fmt: 'vol' })] }; },
    },
    {
      id: 'atr', short: 'ATR', cat: 'measure', place: 'pane', height: 90, format: 'price',
      name: 'ATR — Biên độ dao động thực tế (14)',
      desc: 'Biên độ dao động bình quân để đặt chốt lời, cắt lỗ và quản trị rủi ro vị thế.',
      defaults: { n: 14 },
      schema: [{ k: 'n', label: 'Kỳ' }],
      title: (p) => `ATR (${p.n})`,
      compute: (ctx, p) => {
        const a = TA.atr(ctx.h, ctx.l, ctx.c, +p.n);
        return { series: [line('a', a, '#fb923c', { label: 'ATR', fmt: 'price' })], legend: (i) => [{ t: 'ATR% ' + U.num(a[i] / ctx.c[i] * 100, 2) + '%', c: '#fb923c' }] };
      },
    },
    {
      id: 'pe', short: 'P/E', cat: 'valuation', place: 'pane', height: 100, format: 'num',
      name: 'P/E lịch sử theo ngày (dải trung bình ±1/±2 độ lệch chuẩn)',
      desc: 'P/E từng ngày theo dữ liệu nguồn. Dải TB ±1/±2 độ lệch chuẩn giúp nhận biết vùng đắt/rẻ so với lịch sử.',
      defaults: {}, load: loadRatio('PRICE_TO_EARNINGS'),
      title: () => 'P/E lịch sử',
      compute: (ctx, p, hist) => bandSeries(alignDaily(ctx.bars, hist || []), '#22d3ee'),
    },
    {
      id: 'pb', short: 'P/B', cat: 'valuation', place: 'pane', height: 100, format: 'num',
      name: 'P/B lịch sử theo ngày (dải trung bình ±1/±2 độ lệch chuẩn)',
      desc: 'P/B từng ngày theo dữ liệu nguồn, kèm dải trung bình ±1/±2 độ lệch chuẩn trên toàn lịch sử.',
      defaults: {}, load: loadRatio('PRICE_TO_BOOK'),
      title: () => 'P/B lịch sử',
      compute: (ctx, p, hist) => bandSeries(alignDaily(ctx.bars, hist || []), '#f472b6'),
    },
  ];

  window.IndicatorRegistry = {
    CATS, list: LIST,
    get: (id) => LIST.find((x) => x.id === id),
  };
})();
