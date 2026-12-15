/* =====================================================================
 * BỘ ĐỆM GIÁ DÙNG CHUNG + LỊCH PHIÊN GIAO DỊCH
 * ---------------------------------------------------------------------
 * MD.daily(sym)  : nến ngày (~2 năm gần nhất), tự cập nhật phần cuối, không gọi lại quá dày.
 * MD.ratios(sym) : lịch sử P/E, P/B (đệm 6 giờ).
 * TD             : danh sách phiên (lấy từ VN-Index) để tính T+2, số phiên nắm giữ.
 * Dùng cho: danh mục đề xuất, tài khoản ảo, Robot, cảnh báo danh mục.
 * ===================================================================== */
(function () {
  const cache = {}; const ratioCache = {};
  const DAY = 86400;
  const iso = (t) => new Date(t * 1000).toISOString().slice(0, 10);
  const vnNowSec = () => Math.floor(Date.now() / 1000);

  const MD = {
    iso,
    // minFresh: số giây tối thiểu giữa hai lần làm mới phần cuối
    async daily(sym, { minFresh = 8, years = 2.2 } = {}) {
      // bộ đệm có thể giữ nhiều năm hơn mức cần (vd 11 năm sau khi kiểm định): chỉ trả phần `years` năm gần nhất
      const cut = (b) => { const k = Math.round(years * 252) + 5; return b.length > k ? b.slice(-k) : b; };
      const c = cache[sym]; const now = Date.now();
      if (c && c.bars.length && c.years >= years && now - c.at < minFresh * 1000) return cut(c.bars); // đủ số năm cần và vừa làm mới
      if (c && c.bars.length && c.years >= years) {
        if (!c.pending) {
          c.pending = (async () => {
            try {
              const last = c.bars[c.bars.length - 1];
              const f = await DataAPI.candles(sym, 'D', { from: last.time - 4 * DAY });
              if (f.length) c.bars = c.bars.filter((b) => b.time < f[0].time).concat(f);
              c.at = Date.now();
            } catch (e) { /* giữ dữ liệu cũ */ }
            c.pending = null; return c.bars;
          })();
        }
        return cut(await c.pending);
      }
      const bars = await DataAPI.candles(sym, 'D', { from: vnNowSec() - Math.round(years * 365 * DAY) });
      cache[sym] = { bars, at: Date.now(), years };
      return bars;
    },
    peek(sym) { return cache[sym] ? cache[sym].bars : null; },
    put(sym, bars, years = 2.2) { if (bars && bars.length) cache[sym] = { bars, at: Date.now(), years }; },
    async ratios(sym) {
      if (U.isIndex(sym)) return { pe: [], pb: [] };
      const r = ratioCache[sym]; if (r && Date.now() - r.at < 6 * 3600e3) return r;
      const [pe, pb] = await Promise.all([DataAPI.ratioHistory(sym, 'PRICE_TO_EARNINGS').catch(() => []), DataAPI.ratioHistory(sym, 'PRICE_TO_BOOK').catch(() => [])]);
      return (ratioCache[sym] = { pe, pb, at: Date.now() });
    },
    // tải nhiều mã song song (giới hạn 4 yêu cầu cùng lúc)
    async many(syms, fn, onProgress, conc = 4) {
      const out = {}; let k = 0, done = 0;
      const worker = async () => { while (k < syms.length) { const s = syms[k++]; try { out[s] = await fn(s); } catch (e) { out[s] = null; } done++; if (onProgress) onProgress(done, syms.length, s); } };
      await Promise.all(Array.from({ length: Math.min(conc, syms.length) }, worker));
      return out;
    },
    // giá gần nhất + tham chiếu (giá đóng cửa phiên trước) từ nến ngày
    last(sym) {
      const b = MD.peek(sym); if (!b || !b.length) return null;
      const x = b[b.length - 1], p = b.length > 1 ? b[b.length - 2] : x;
      return { price: x.close, ref: p.close, high: x.high, low: x.low, open: x.open, day: iso(x.time), time: x.time, chg: x.close - p.close, pct: (x.close / p.close - 1) * 100 };
    },
    // bước giá: HOSE 10 / 50 / 100 đồng theo vùng giá (<10.000, <50.000, còn lại); HNX, UPCoM 100 đồng
    tick(price, exch = 'HOSE') { return exch && exch !== 'HOSE' ? 100 : price < 10000 ? 10 : price < 50000 ? 50 : 100; },
    round(price, exch, mode = 'near') { const t = MD.tick(price, exch); const f = mode === 'down' ? Math.floor : mode === 'up' ? Math.ceil : Math.round; return f(price / t) * t; },
    // giá trần/sàn từ giá tham chiếu và biên độ sàn (HOSE 7%, HNX 10%, UPCoM 15%)
    band(ref, exch = 'HOSE') { const b = { HOSE: 0.07, HNX: 0.1, UPCOM: 0.15 }[exch] || 0.07; return { ceil: MD.round(ref * (1 + b), exch, 'down'), floor: MD.round(ref * (1 - b), exch, 'up') }; },
    // giá trị giao dịch bình quân 20 phiên (đồng)
    avgValue(bars, n = 20) { const s = bars.slice(-n); return s.length ? s.reduce((a, b) => a + b.close * b.volume, 0) / s.length : 0; },
  };

  /* ---------- lịch phiên ---------- */
  const TD = {
    days: [],
    set(indexBars) { if (indexBars && indexBars.length) TD.days = indexBars.map((b) => iso(b.time)); },
    today: () => iso(vnNowSec() + 7 * 3600),
    // vị trí của ngày trong lịch phiên (ngày chưa có trong lịch -> tính tiếp theo thứ 2–6)
    idx(day) {
      const D = TD.days; if (!D.length) return weekdayIndex(day);
      let lo = 0, hi = D.length - 1;
      if (day > D[hi]) return hi + weekdaysBetween(D[hi], day);
      while (lo <= hi) { const m = (lo + hi) >> 1; if (D[m] === day) return m; if (D[m] < day) lo = m + 1; else hi = m - 1; }
      return lo - 0.5; // ngày nghỉ: nằm giữa hai phiên
    },
    // số phiên từ ngày a đến ngày b (mua phiên a, bán được khi between(a, b) >= 2 — quy tắc T+2)
    between(a, b) { return Math.floor(TD.idx(b)) - Math.floor(TD.idx(a)); },
    // phiên đã kết thúc gần nhất (sau 15:00 tính là xong phiên hôm nay)
    lastClosed() {
      const t = TD.today(); const v = new Date(vnNowSec() * 1000 + 7 * 3600e3); const hm = v.getUTCHours() * 60 + v.getUTCMinutes();
      const wd = v.getUTCDay(); const D = TD.days;
      const todayDone = wd >= 1 && wd <= 5 && hm >= 15 * 60 + 5;
      const past = D.filter((d) => d < t); const lastPast = past[past.length - 1] || null;
      if (todayDone && D.includes(t)) return t;
      return lastPast;
    },
  };
  // đếm số ngày thứ 2–6 trong khoảng (a, b] (dùng khi chưa có lịch phiên, bỏ qua ngày lễ)
  function weekdaysBetween(a, b) {
    let n = 0; const d = new Date(a + 'T00:00:00Z'); const end = new Date(b + 'T00:00:00Z');
    for (let k = 0; k < 4000 && d < end; k++) { d.setUTCDate(d.getUTCDate() + 1); const w = d.getUTCDay(); if (w >= 1 && w <= 5) n++; }
    return n;
  }
  const weekdayIndex = (day) => weekdaysBetween('2015-01-01', day);

  window.MD = MD; window.TD = TD;
})();
