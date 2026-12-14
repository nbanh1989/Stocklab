/* =====================================================================
 * SỔ KHUYẾN NGHỊ THỰC TẾ  —  ghi lại mỗi khuyến nghị MUA và tự chấm kết quả
 * ---------------------------------------------------------------------
 * - Mỗi khi Hội đồng Agent cho MUA / MUA MẠNH ở kỳ hạn nào, ghi 1 dòng
 *   (mã, kỳ hạn, phiên, vùng mua, cắt lỗ, MT1, MT2). Trong phiên: "tạm tính",
 *   nếu đến cuối phiên không còn là MUA thì dòng tạm tính bị xoá.
 * - Khi có nến mới, tự chấm: CHỜ KHỚP → (khớp khi giá về vùng mua) ĐANG MỞ →
 *   ĐẠT MT1 (thắng) / CẮT LỖ (thua) / HẾT HẠN (đóng ở giá cuối kỳ) / KHÔNG KHỚP.
 *   Cùng 1 phiên chạm cả cắt lỗ và MT1 thì tính là CẮT LỖ (thận trọng).
 * Lưu trong trình duyệt (localStorage, khoá 'journal'), tối đa 3.000 dòng.
 * ===================================================================== */
(function () {
  const WINDOW = { short: { fill: 5, hold: 20 }, medium: { fill: 10, hold: 120 }, long: { fill: 20, hold: 250 } };
  const STATUS = {
    pending: { label: 'Chờ khớp', cls: 'ref' }, open: { label: 'Đang mở', cls: 'accent' }, win: { label: 'Đạt MT1', cls: 'up' },
    loss: { label: 'Cắt lỗ', cls: 'down' }, expired: { label: 'Hết hạn', cls: 'muted' }, nofill: { label: 'Không khớp', cls: 'muted' },
  };
  const J = { STATUS };
  J.all = () => U.store.get('journal', []);
  J.save = (list) => U.store.set('journal', list.slice(-3000));

  // Ghi khuyến nghị của 1 mã (gọi sau mỗi lần Hội đồng Agent tính xong)
  J.log = (sym, d) => {
    if (!d || !d.horizons || (window.DataAPI && DataAPI.demo)) return;
    const list = J.all(); let changed = false;
    for (const h of Object.values(d.horizons)) {
      const id = `${sym}|${h.key}|${d.time}`; const k = list.findIndex((x) => x.id === id);
      const buy = h.action === 'MUA' || h.action === 'MUA MẠNH';
      if (buy) {
        const e = { id, sym, hz: h.key, t: d.time, action: h.action, score: h.score100, price: d.price, buyLow: h.plan.buyLow, buyHigh: h.plan.buyHigh,
          stop: h.plan.stop, t1: h.plan.t1, t2: h.plan.t2, tuned: !!(d.tuned && h.isTuned), tentative: !!d.tentative, status: 'pending', logged: Date.now() };
        // tín hiệu MUA kéo dài nhiều phiên chỉ tính là 1 khuyến nghị (đang chờ khớp / đang mở thì không ghi thêm)
        const active = list.some((x) => x.sym === sym && x.hz === h.key && x.id !== id && x.t < d.time && (x.status === 'pending' || x.status === 'open'));
        if (k < 0 && !active) { list.push(e); changed = true; }
        else if (list[k].status === 'pending' && list[k].tentative) { list[k] = { ...list[k], ...e }; changed = true; }
      } else if (k >= 0 && list[k].tentative && list[k].status === 'pending') { list.splice(k, 1); changed = true; }
    }
    if (changed) J.save(list);
  };

  // Chấm kết quả cho các khuyến nghị của 1 mã dựa trên nến ngày mới nhất
  J.evaluate = (sym, bars, risk) => {
    if (!bars || !bars.length) return;
    const rk = { ...(window.Agents ? Agents.DEFAULT_RISK : { feePct: 0.15, taxPct: 0.1 }), ...(risk || {}) };
    const fee = rk.feePct / 100, tax = rk.taxPct / 100;
    const list = J.all(); let changed = false;
    const lastT = bars[bars.length - 1].time;
    for (const e of list) {
      if (e.sym !== sym || !(e.status === 'pending' || e.status === 'open')) continue;
      if (e.t >= lastT) continue; // phiên khuyến nghị chưa kết thúc
      if (e.tentative) { e.tentative = false; changed = true; } // đã qua phiên -> chốt
      let i0 = bars.findIndex((b) => b.time === e.t); if (i0 < 0) i0 = bars.findIndex((b) => b.time > e.t) - 1;
      if (i0 < 0) continue;
      const W = WINDOW[e.hz] || WINDOW.medium;
      for (let j = i0 + 1; j < bars.length; j++) {
        const b = bars[j];
        if (e.status === 'pending') {
          if (b.low <= e.buyHigh) { e.status = 'open'; e.fillT = b.time; e.fillPx = Math.min(b.open, e.buyHigh); changed = true; }
          else if (j - i0 >= W.fill) { e.status = 'nofill'; e.closeT = b.time; changed = true; break; }
          if (e.status !== 'open') continue;
        }
        const held = bars.findIndex((x) => x.time === e.fillT);
        const n = j - held;
        if (n >= 2 && b.low <= e.stop) { e.status = 'loss'; e.closeT = b.time; e.closePx = Math.min(b.open, e.stop); }
        else if (n >= 2 && b.high >= e.t1) { e.status = 'win'; e.closeT = b.time; e.closePx = Math.max(b.open, e.t1); }
        else if (n >= W.hold) { e.status = 'expired'; e.closeT = b.time; e.closePx = b.close; }
        if (e.closePx) { e.ret = ((e.closePx * (1 - fee - tax)) / (e.fillPx * (1 + fee)) - 1) * 100; changed = true; break; }
        e.lastPx = b.close; e.unreal = ((b.close / e.fillPx) - 1) * 100; changed = true;
      }
    }
    if (changed) J.save(list);
  };

  J.stats = (list) => {
    const out = {};
    for (const k of ['short', 'medium', 'long']) {
      const L = list.filter((e) => e.hz === k);
      const closed = L.filter((e) => ['win', 'loss', 'expired'].includes(e.status));
      const wins = closed.filter((e) => e.ret > 0).length;
      out[k] = {
        total: L.length, pending: L.filter((e) => e.status === 'pending').length, open: L.filter((e) => e.status === 'open').length,
        win: L.filter((e) => e.status === 'win').length, loss: L.filter((e) => e.status === 'loss').length, expired: L.filter((e) => e.status === 'expired').length,
        nofill: L.filter((e) => e.status === 'nofill').length, closed: closed.length,
        winRate: closed.length ? (wins / closed.length) * 100 : null,
        avg: closed.length ? closed.reduce((a, e) => a + e.ret, 0) / closed.length : null,
      };
    }
    return out;
  };

  J.csv = () => {
    const H = ['Phiên', 'Mã', 'Kỳ hạn', 'Khuyến nghị', 'Điểm', 'Giá', 'Vùng mua thấp', 'Vùng mua cao', 'Cắt lỗ', 'MT1', 'MT2', 'Trạng thái', 'Giá khớp', 'Giá đóng', 'Lãi/lỗ %', 'Thông số'];
    const rows = J.all().map((e) => [U.date(e.t), e.sym, e.hz, e.action, e.score, e.price, e.buyLow, e.buyHigh, e.stop, e.t1, e.t2, STATUS[e.status].label, e.fillPx || '', e.closePx || '', e.ret == null ? '' : e.ret.toFixed(2), e.tuned ? 'tối ưu' : 'mặc định'].join(','));
    return '﻿' + [H.join(','), ...rows].join('\n');
  };

  window.Journal = J;
})();
