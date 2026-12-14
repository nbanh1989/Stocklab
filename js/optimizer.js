/* =====================================================================
 * RÀ SOÁT & TỐI ƯU KHUYẾN NGHỊ  (walk-forward, chống khớp quá mức)
 * ---------------------------------------------------------------------
 * 1. Tải ~11 năm nến ngày của cả rổ mã, tính điểm 9 agent cho từng phiên.
 * 2. Chia thời gian: 70% đầu = TRONG MẪU (để dò thông số),
 *    30% gần nhất = NGOÀI MẪU (để kiểm tra, không dùng khi dò).
 * 3. Với mỗi kỳ hạn, thử lưới thông số: ngưỡng vào, ngưỡng ra, cắt lỗ (× ATR),
 *    bộ lọc thị trường chung, bộ trọng số agent. Chọn bộ có điểm tốt nhất TRONG MẪU
 *    (kỳ vọng/độ lệch × √số lệnh, bắt buộc đủ lệnh và hệ số lãi > 1).
 * 4. CHỈ chấp nhận nếu bộ đó vẫn có lãi NGOÀI MẪU và không kém thông số mặc định;
 *    nếu không, giữ mặc định (tránh "học vẹt" quá khứ).
 * 5. Tính "độ hợp" của từng mã: mã nào lịch sử thua lỗ với hệ thống sẽ bị giảm 50% tỷ trọng.
 * Kết quả lưu ở localStorage (khoá 'tuned'), dùng cho khuyến nghị từ phiên giao dịch kế tiếp.
 * ===================================================================== */
(function () {
  const GRIDS = {
    short: { entry: [20, 30, 40], exit: [-15, -5, 5], stopAtr: [1.2, 1.5, 2], marketMin: [null, 0] },
    medium: { entry: [15, 25, 35], exit: [-20, -10, 0], stopAtr: [2, 2.5, 3.2], marketMin: [null, 0] },
    long: { entry: [10, 20, 30], exit: [-30, -20, -10], stopAtr: [3, 3.5, 4.5], marketMin: [null, 0] },
  };
  const IS_SHARE = 0.7;
  const sleep = () => new Promise((r) => setTimeout(r, 0));

  // Phiên giao dịch kế tiếp (bỏ thứ Bảy, Chủ nhật; chưa tính ngày lễ)
  // Phiên giao dịch kế tiếp: trước 9:00 ngày thường là phiên hôm nay, sau đó là ngày làm việc kế tiếp
  function nextSession() {
    const d = U.vnNow(); const wd = d.getUTCDay(); const hm = d.getUTCHours() * 60 + d.getUTCMinutes();
    if (wd >= 1 && wd <= 5 && hm < 9 * 60) return d.toISOString().slice(0, 10);
    do { d.setUTCDate(d.getUTCDate() + 1); } while (d.getUTCDay() === 0 || d.getUTCDay() === 6);
    return d.toISOString().slice(0, 10);
  }

  async function loadSet(symbols, onProgress) {
    const idx = await DataAPI.candles('VNINDEX', 'D', { ttl: 600 }).catch(() => []);
    const from = Math.floor(Date.now() / 1000) - 4200 * 86400;
    const out = []; let done = 0; const q = [...symbols];
    await Promise.all(Array.from({ length: 4 }, async () => {
      while (q.length) {
        const s = q.shift();
        try {
          const [bars, pe, pb] = await Promise.all([DataAPI.candles(s, 'D', { from, ttl: 300 }),
            DataAPI.ratioHistory(s, 'PRICE_TO_EARNINGS').catch(() => []), DataAPI.ratioHistory(s, 'PRICE_TO_BOOK').catch(() => [])]);
          if (bars.length >= 300) {
            const d = Agents.decide(bars, { index: idx, pe, pb, keepRaw: true, symbol: s });
            if (d && d.raw) {
              const { X, A, start } = d.raw;
              out.push({ sym: s, X, A, start, n: X.n, split: start + Math.floor((X.n - start) * IS_SHARE) });
            }
          }
        } catch (e) { console.warn('optimizer', s, e); }
        done++; onProgress && onProgress('Tải dữ liệu & chấm điểm agent', done, symbols.length);
        await sleep();
      }
    }));
    return out;
  }

  function evalSet(sets, hp, risk, cons) {
    const IS = [], OOS = [], perSym = {};
    sets.forEach((ds, j) => {
      const a = Agents.simulate(ds.X, cons[j], hp, risk, ds.start, ds.split, ds.A.market).trades;
      const b = Agents.simulate(ds.X, cons[j], hp, risk, ds.split, ds.n, ds.A.market).trades;
      IS.push(...a); OOS.push(...b); perSym[ds.sym] = a.concat(b);
    });
    const avgMdd = Object.values(perSym).map((t) => Agents.stats(t)).filter((s) => s.n).map((s) => s.mdd);
    return { is: Agents.stats(IS), oos: Agents.stats(OOS), full: Agents.stats(IS.concat(OOS)), perSym, mdd: avgMdd.length ? avgMdd.reduce((x, y) => x + y, 0) / avgMdd.length : null };
  }

  async function run({ symbols, risk, scope, onProgress }) {
    risk = { ...Agents.DEFAULT_RISK, ...(risk || {}) };
    const sets = await loadSet(symbols, onProgress);
    if (!sets.length) throw new Error('Không tải được dữ liệu đủ dài (cần ≥ 300 phiên) cho rổ mã này');
    const single = sets.length === 1;
    const minIS = single ? 8 : Math.max(25, sets.length), minOOS = single ? 3 : Math.max(8, Math.round(sets.length / 3));
    const res = { date: U.todayISO(), effectiveFrom: nextSession(), scope, symbols: sets.map((s) => s.sym), minIS, minOOS, horizons: {}, fit: {} };
    const keys = Object.keys(Agents.HORIZONS), wsets = Object.keys(Agents.WEIGHT_SETS);
    let step = 0; const total = keys.length * wsets.length;
    for (const k of keys) {
      const g = GRIDS[k]; const base = Agents.params(k, null);
      const consDef = sets.map((ds) => Agents.consensusSeries(ds.A, base.weights, ds.n, ds.start));
      const def = evalSet(sets, base, risk, consDef);
      let best = null; const tried = [];
      for (const w of wsets) {
        const hpW = Agents.params(k, { horizons: { [k]: { wset: w } } });
        const cons = w === 'balanced' ? consDef : sets.map((ds) => Agents.consensusSeries(ds.A, hpW.weights, ds.n, ds.start));
        for (const entry of g.entry) for (const exit of g.exit) for (const stopAtr of g.stopAtr) for (const marketMin of g.marketMin) {
          if (exit >= entry) continue;
          const p = { entry, exit, stopAtr, marketMin, wset: w }; const hp = { ...hpW, ...p };
          const tr = []; sets.forEach((ds, j) => tr.push(...Agents.simulate(ds.X, cons[j], hp, risk, ds.start, ds.split, ds.A.market).trades));
          const st = Agents.stats(tr); const obj = Agents.objective(st, minIS);
          tried.push({ p, obj, n: st.n, win: st.win, exp: st.exp, pf: st.pf });
          if (obj > (best ? best.obj : -Infinity)) best = { p, obj, cons };
        }
        step++; onProgress && onProgress('Dò thông số ' + Agents.HORIZONS[k].label, step, total);
        await sleep();
      }
      let chosen = null, accepted = false, reason;
      if (best) {
        chosen = evalSet(sets, Agents.params(k, { horizons: { [k]: best.p } }), risk, best.cons);
        const oD = Agents.objective(def.oos, minOOS), oB = Agents.objective(chosen.oos, minOOS);
        if (chosen.oos.n >= minOOS && chosen.oos.exp > 0 && oB >= oD) { accepted = true; reason = 'Có lãi và tốt hơn thông số mặc định trên dữ liệu ngoài mẫu (30% thời gian gần nhất).'; }
        else if (chosen.oos.n < minOOS) reason = `Ngoài mẫu chỉ có ${chosen.oos.n} lệnh (cần ≥ ${minOOS}) — chưa đủ để kết luận, giữ mặc định.`;
        else if (!(chosen.oos.exp > 0)) reason = 'Bộ tốt nhất trong mẫu lại thua lỗ ngoài mẫu (dấu hiệu khớp quá mức) — giữ mặc định.';
        else reason = 'Không tốt hơn thông số mặc định trên dữ liệu ngoài mẫu — giữ mặc định.';
      } else reason = `Không bộ thông số nào đủ ${minIS} lệnh và có hệ số lãi > 1 trong mẫu — giữ mặc định.`;
      const use = accepted ? chosen : def;
      for (const [sym, trades] of Object.entries(use.perSym)) {
        const st = Agents.stats(trades); (res.fit[sym] = res.fit[sym] || {})[k] = { n: st.n, win: st.win, exp: st.exp, pf: st.pf };
      }
      const slim = (r) => r && { is: r.is, oos: r.oos, full: r.full, mdd: r.mdd };
      res.horizons[k] = { def: slim(def), best: chosen ? { p: best.p, ...slim(chosen) } : null, accepted, reason, top: tried.filter((t) => t.obj > -Infinity).sort((a, b) => b.obj - a.obj).slice(0, 5) };
    }
    return res;
  }

  function apply(res) {
    const tuned = {
      date: res.date, effectiveFrom: res.effectiveFrom, scope: res.scope, nSymbols: res.symbols.length,
      horizons: Object.fromEntries(Object.entries(res.horizons).filter(([, h]) => h.accepted && h.best).map(([k, h]) => [k, h.best.p])),
      fit: res.fit,
    };
    U.store.set('tuned', tuned);
    return tuned;
  }

  window.Optimizer = {
    GRIDS, run, apply, nextSession,
    get: () => U.store.get('tuned', null),
    reset: () => U.store.del('tuned'),
    lastResults: () => U.store.get('reviewResults', null),
    saveResults: (r) => U.store.set('reviewResults', r),
  };
})();
