/* =====================================================================
 * TÀI KHOẢN ẢO (giao dịch giấy) — THỦ CÔNG và ROBOT TỰ ĐỘNG
 * ---------------------------------------------------------------------
 * Mặc định tạo 2 tài khoản, mỗi tài khoản 1 tỷ đồng:
 *  • "Tự giao dịch": bạn đặt lệnh ảo theo khuyến nghị (hoặc theo ý mình), gắn kỳ hạn T+/NH/TH/DH.
 *  • "Robot tự động": chia 4 ngăn vốn (T+, NH, TH, DH — mặc định 25% mỗi ngăn), tự mua các mã
 *    đạt quy tắc của Danh mục đề xuất (screener.js) và tự bán theo cắt lỗ, dời cắt lỗ theo ATR,
 *    hoặc khi Hội đồng Agent hạ khuyến nghị. Robot không nhìn trước: quyết định trên giá đóng cửa
 *    phiên D, đặt lệnh giới hạn cho phiên D+1 (giá ≤ cận trên vùng mua, không mua đuổi).
 * Quy tắc mô phỏng (giống thị trường VN, đơn giản hoá):
 *  - Lô 100 cổ phiếu; phí mua/bán và thuế bán lấy từ "Vốn & rủi ro" (mặc định 0,15% và 0,1%).
 *  - Cổ phiếu mua phiên D bán được từ phiên D+2 (T+2). Tiền bán dùng mua ngay (giả định ứng trước, bỏ qua phí ứng).
 *  - Lệnh thị trường trong giờ khớp ở giá khớp gần nhất; ngoài giờ thành lệnh ATO phiên kế tiếp (giá mở cửa).
 *  - Lệnh giới hạn (LO) có hiệu lực trong phiên; khớp khi giá chạm giá đặt; hết phiên chưa khớp thì huỷ.
 *  - Không mô phỏng độ sâu sổ lệnh / trượt giá; giá trần/sàn chỉ dùng để kiểm tra giá đặt.
 * ===================================================================== */
(function () {
  const KEY = 'paper';
  const INITIAL = 1e9;
  const HZ = {
    tplus: { key: 'tplus', label: 'Lướt T+', abbr: 'T+', color: '#f472b6', range: '2–15 phiên' },
    ...Object.fromEntries(Object.entries(Agents.HORIZONS).map(([k, h]) => [k, { key: k, label: h.label, abbr: h.abbr, color: h.color, range: h.range }])),
  };
  const HZ_KEYS = ['tplus', 'short', 'medium', 'long'];
  // maxSymbolPct: tổng 1 mã ở mọi ngăn ≤ % tài sản; cooldown: số phiên không mua lại mã vừa cắt lỗ ở cùng ngăn
  const ROBOT_DEF = { scope: 'VN30W', alloc: { tplus: 25, short: 25, medium: 25, long: 25 }, maxPos: { tplus: 4, short: 4, medium: 5, long: 5 }, maxWeight: 35, tplusMaxHold: 15, maxSymbolPct: 20, cooldown: 5 };
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const nowSec = () => Math.floor(Date.now() / 1000);
  const fee = () => { const r = { ...Agents.DEFAULT_RISK, ...((window.App && App.state && App.state.risk) || {}) }; return { fee: r.feePct / 100, tax: r.taxPct / 100 }; };
  const lot100 = (x) => Math.floor(x / 100) * 100;

  const P = { HZ, HZ_KEYS, INITIAL, ROBOT_DEF, busy: false };

  /* ------------------------- lưu trữ ------------------------- */
  P.db = () => { const d = U.store.get(KEY, null); return d && Array.isArray(d.accounts) ? d : { v: 1, accounts: [], deleted: [] }; };
  P.saveDb = (d) => U.store.set(KEY, d);
  P.accounts = () => P.db().accounts;
  P.get = (id) => P.accounts().find((a) => a.id === id) || null;
  P.put = (acc) => { const d = P.db(); acc.rev = (acc.rev || 0) + 1; acc.upd = Date.now(); const i = d.accounts.findIndex((a) => a.id === acc.id); if (i < 0) d.accounts.push(acc); else d.accounts[i] = acc; P.saveDb(d); return acc; };
  P.remove = (id) => { const d = P.db(); d.accounts = d.accounts.filter((a) => a.id !== id); d.deleted = [...new Set([...(d.deleted || []), id])]; P.saveDb(d); };

  P.create = (type, name, initial = INITIAL, opts = {}) => {
    const start = opts.startDay || TD.lastClosed() || U.todayISO();
    const acc = { id: type[0] + uid(), type, name, initial, created: U.todayISO(), startDay: start, cash: initial, lots: [], orders: [], fills: [], trades: [], nav: [], log: [], lastDay: type === 'robot' ? null : start, autoStop: false, rev: 0 };
    if (type === 'robot') {
      acc.settings = U.clone(ROBOT_DEF); acc.sleeveCash = {}; acc.pending = [];
      HZ_KEYS.forEach((k) => { acc.sleeveCash[k] = initial * acc.settings.alloc[k] / 100; });
      acc.cash = initial; acc.firstDecisionDay = start; acc.backfill = !!opts.startDay;
    }
    return P.put(acc);
  };
  P.ensureDefaults = () => {
    const acc = P.accounts();
    if (!acc.some((a) => a.type === 'manual')) P.create('manual', 'Tự giao dịch');
    if (!acc.some((a) => a.type === 'robot')) P.create('robot', 'Robot tự động');
  };
  P.reset = (id, opts = {}) => {
    const a = P.get(id); if (!a) return null; P.remove(id);
    const d = P.db(); d.deleted = (d.deleted || []).filter((x) => x !== id); P.saveDb(d);
    const n = P.create(a.type, a.name, opts.initial || a.initial, opts); return n;
  };

  /* ------------------------- tính toán chung ------------------------- */
  P.price = (sym) => { const l = MD.last(sym); return l ? l.price : null; };
  // nhóm lô theo (mã, kỳ hạn)
  P.positions = (acc, hz) => {
    const m = new Map();
    for (const l of acc.lots) {
      if (hz && l.hz !== hz) continue;
      const k = l.sym + '|' + l.hz; const g = m.get(k) || { sym: l.sym, hz: l.hz, qty: 0, cost: 0, lots: [], stop: null, t1: null, t2: null, firstDay: l.day };
      g.qty += l.qty; g.cost += l.cost; g.lots.push(l);
      g.stop = l.stop != null ? Math.max(g.stop ?? -Infinity, l.stop) : g.stop; g.t1 = g.t1 ?? l.t1; g.t2 = g.t2 ?? l.t2; if (l.day < g.firstDay) g.firstDay = l.day;
      m.set(k, g);
    }
    const today = TD.today();
    return [...m.values()].map((g) => {
      const px = P.price(g.sym); const avg = g.cost / g.qty;
      const sellable = g.lots.filter((l) => TD.between(l.day, today) >= 2).reduce((a, l) => a + l.qty, 0);
      const value = px != null ? g.qty * px : g.cost;
      const { fee: f, tax } = fee(); const net = value * (1 - f - tax);
      return { ...g, avg, price: px, value, pnl: net - g.cost, pnlPct: (net / g.cost - 1) * 100, sellable, days: TD.between(g.firstDay, today) };
    }).sort((a, b) => b.value - a.value);
  };
  P.reserved = (acc) => acc.orders.filter((o) => o.status === 'pending' && o.side === 'buy').reduce((a, o) => a + o.qty * (o.limit || o.refPx) * (1 + fee().fee), 0);
  P.equity = (acc, hz) => {
    const pos = P.positions(acc, hz); const mv = pos.reduce((a, p) => a + (p.price != null ? p.qty * p.price : p.cost), 0);
    const cash = hz ? (acc.type === 'robot' ? acc.sleeveCash[hz] : null) : acc.cash;
    return cash == null ? null : cash + mv;
  };

  function applyFill(acc, f) {
    const { fee: fr, tax } = f.rates || fee();
    const val = f.qty * f.px;
    if (f.side === 'buy') {
      const fe = val * fr;
      acc.lots.push({ id: uid(), sym: f.sym, hz: f.hz, qty: f.qty, px: f.px, cost: val + fe, day: f.day, time: f.time, stop: f.stop ?? null, t1: f.t1 ?? null, t2: f.t2 ?? null, src: f.src || '' });
      acc.cash -= val + fe; if (acc.type === 'robot') acc.sleeveCash[f.hz] -= val + fe;
      acc.fills.push({ id: f.id || uid(), day: f.day, time: f.time, sym: f.sym, hz: f.hz, side: 'buy', qty: f.qty, px: f.px, fee: fe, tax: 0, why: f.why || '' });
      return { cost: val + fe };
    }
    // bán: trừ dần các lô cũ nhất (FIFO) đã đủ T+2
    let left = f.qty; const fe = val * fr, tx = val * tax; const proceeds = val - fe - tx;
    const lots = acc.lots.filter((l) => l.sym === f.sym && l.hz === f.hz && TD.between(l.day, f.day) >= 2).sort((a, b) => (a.day < b.day ? -1 : 1));
    for (const l of lots) {
      if (!left) break; const q = Math.min(left, l.qty); const share = q / l.qty; const cost = l.cost * share;
      const net = proceeds * (q / f.qty);
      acc.trades.push({ id: uid(), sym: f.sym, hz: f.hz, qty: q, buyPx: l.px, sellPx: f.px, buyDay: l.day, sellDay: f.day, cost, net, pnl: net - cost, ret: (net / cost - 1) * 100, days: TD.between(l.day, f.day), why: f.why || '' });
      l.qty -= q; l.cost -= cost; left -= q;
    }
    acc.lots = acc.lots.filter((l) => l.qty > 0);
    acc.cash += proceeds; if (acc.type === 'robot') acc.sleeveCash[f.hz] += proceeds;
    acc.fills.push({ id: f.id || uid(), day: f.day, time: f.time, sym: f.sym, hz: f.hz, side: 'sell', qty: f.qty - left, px: f.px, fee: fe, tax: tx, why: f.why || '' });
    return { proceeds };
  }

  /* ========================= TÀI KHOẢN THỦ CÔNG ========================= */
  // ctx: { price, ref, ceil, floor } của mã; trả về { ok, msg, order }
  P.placeOrder = (accId, o, ctx = {}) => {
    const acc = P.get(accId); if (!acc) return { ok: false, msg: 'Không thấy tài khoản' };
    if (DataAPI.demo) return { ok: false, msg: 'Đang dùng dữ liệu mẫu — không đặt lệnh ảo được' };
    const sym = String(o.sym || '').toUpperCase(); const qty = Math.floor(+o.qty || 0); const hz = HZ[o.hz] ? o.hz : 'medium';
    if (!sym) return { ok: false, msg: 'Chưa nhập mã' };
    if (U.isIndex(sym)) return { ok: false, msg: 'Không giao dịch được chỉ số' };
    const px = ctx.price || P.price(sym); if (!px) return { ok: false, msg: 'Chưa có giá của mã này, thử lại sau vài giây' };
    const { fee: fr } = fee();
    const type = o.type === 'LO' ? 'LO' : 'MP'; const limit = type === 'LO' ? +o.limit : null;
    if (qty <= 0) return { ok: false, msg: 'Khối lượng phải lớn hơn 0' };
    if (type === 'LO' && !(limit > 0)) return { ok: false, msg: 'Nhập giá đặt cho lệnh LO' };
    if (type === 'LO' && ctx.ceil && ctx.floor && (limit > ctx.ceil * 1.0001 || limit < ctx.floor * 0.9999)) return { ok: false, msg: `Giá đặt phải trong khoảng sàn ${U.price(ctx.floor)} – trần ${U.price(ctx.ceil)}` };
    const trading = U.isTradingTime() && TD.idx(TD.today()) % 1 === 0;
    const forDay = trading ? TD.today() : Optimizer.nextSession();
    if (o.side === 'buy') {
      if (qty % 100) return { ok: false, msg: 'Mua theo lô 100 cổ phiếu' };
      const need = qty * (limit || px) * (1 + fr); const avail = acc.cash - P.reserved(acc);
      if (need > avail + 1) return { ok: false, msg: `Không đủ tiền: cần ${U.num(need, 0)} đ, sức mua ${U.num(avail, 0)} đ` };
    } else {
      const lots = acc.lots.filter((l) => l.sym === sym && l.hz === hz);
      const hold = lots.reduce((a, l) => a + l.qty, 0);
      const pend = acc.orders.filter((x) => x.status === 'pending' && x.side === 'sell' && x.sym === sym && x.hz === hz).reduce((a, x) => a + x.qty, 0);
      const sellable = lots.filter((l) => TD.between(l.day, forDay) >= 2).reduce((a, l) => a + l.qty, 0) - pend;
      if (!hold) return { ok: false, msg: `Không nắm giữ ${sym} ở kỳ hạn ${HZ[hz].abbr}` };
      if (qty > sellable) return { ok: false, msg: `Chỉ bán được ${U.num(Math.max(0, sellable), 0)} cp (cổ phiếu mua chưa đủ T+2 chưa bán được)` };
      if (qty % 100 && qty !== sellable) return { ok: false, msg: 'Bán theo lô 100 (hoặc bán hết phần lẻ còn lại)' };
    }
    const ord = { id: 'o' + uid(), sym, side: o.side, hz, qty, type, limit, refPx: px, time: nowSec(), day: TD.today(), forDay, preOpen: !trading, status: 'pending', stop: o.stop ?? null, t1: o.t1 ?? null, t2: o.t2 ?? null, src: o.source || '', note: o.note || '' };
    acc.orders.unshift(ord);
    // trong giờ: lệnh thị trường khớp ngay; LO khớp ngay nếu giá hiện tại đã tốt hơn giá đặt
    if (trading && (type === 'MP' || (o.side === 'buy' ? limit >= px : limit <= px))) fillOrder(acc, ord, px, TD.today(), type === 'MP' ? 'Khớp lệnh thị trường' : 'Khớp LO');
    P.put(acc);
    return { ok: true, order: ord, msg: ord.status === 'filled' ? `Đã khớp ${ord.side === 'buy' ? 'MUA' : 'BÁN'} ${U.num(ord.qty, 0)} ${sym} giá ${U.price(ord.fillPx)}` : `Đã đặt lệnh ${ord.side === 'buy' ? 'MUA' : 'BÁN'} ${U.num(ord.qty, 0)} ${sym} ${type === 'LO' ? 'giá ' + U.price(limit) : 'ATO'} cho phiên ${forDay.split('-').reverse().join('/')}` };
  };
  function fillOrder(acc, ord, px, day, why) {
    applyFill(acc, { side: ord.side, sym: ord.sym, hz: ord.hz, qty: ord.qty, px, day, time: nowSec(), stop: ord.stop, t1: ord.t1, t2: ord.t2, src: ord.src, why, id: 'f' + ord.id });
    ord.status = 'filled'; ord.fillPx = px; ord.fillTime = nowSec(); ord.fillDay = day;
    P.events.push({ acc, kind: 'fill', ord });
  }
  P.cancelOrder = (accId, oid) => { const acc = P.get(accId); const o = acc && acc.orders.find((x) => x.id === oid); if (o && o.status === 'pending') { o.status = 'cancelled'; o.reason = 'Bạn huỷ'; P.put(acc); return true; } return false; };
  P.setLevels = (accId, sym, hz, lv) => { const acc = P.get(accId); if (!acc) return; acc.lots.forEach((l) => { if (l.sym === sym && l.hz === hz) Object.assign(l, lv); }); P.put(acc); };
  P.events = [];

  // Khớp các lệnh chờ của tài khoản thủ công theo giá mới nhất (gọi mỗi lần làm mới giá)
  P.processManual = async (acc) => {
    let changed = false; const today = TD.today(); const trading = U.isTradingTime();
    for (const o of acc.orders.filter((x) => x.status === 'pending')) {
      const bars = await MD.daily(o.sym, { minFresh: 5 }).catch(() => null); if (!bars || !bars.length) continue;
      const b = bars.find((x) => MD.iso(x.time) === o.forDay);
      const after = bars.find((x) => MD.iso(x.time) > o.forDay);
      if (!b) { // chưa có phiên của lệnh
        if (o.forDay < today && after) { o.status = 'cancelled'; o.reason = 'Mã không giao dịch phiên đặt lệnh'; changed = true; }
        continue;
      }
      const done = o.forDay < today || (o.forDay === today && !trading && U.vnNow().getUTCHours() >= 15);
      if (o.type === 'MP') { fillOrder(acc, o, b.open, o.forDay, 'Khớp ATO (giá mở cửa)'); changed = true; continue; }
      const L = o.limit;
      if (o.preOpen) { // đặt trước phiên: cả phiên nằm sau lúc đặt
        if (o.side === 'buy' && b.low <= L) { fillOrder(acc, o, Math.min(b.open, L), o.forDay, 'Khớp LO'); changed = true; continue; }
        if (o.side === 'sell' && b.high >= L) { fillOrder(acc, o, Math.max(b.open, L), o.forDay, 'Khớp LO'); changed = true; continue; }
      } else if (o.forDay === today && trading) { // đặt trong phiên: so với giá hiện tại
        const px = b.close;
        if ((o.side === 'buy' && px <= L) || (o.side === 'sell' && px >= L)) { fillOrder(acc, o, L, today, 'Khớp LO'); changed = true; continue; }
      }
      if (done) {
        // kiểm tra lại bằng nến 5 phút sau lúc đặt (phòng giá chạm giữa hai lần làm mới)
        let hit = false;
        if (!o.preOpen) {
          try { const m5 = await DataAPI.candles(o.sym, '5', { from: o.time - 60, to: o.time + 9 * 3600 }); hit = m5.some((x) => x.time - 25200 >= o.time && (o.side === 'buy' ? x.low <= L : x.high >= L)); } catch (e) { /* */ }
        }
        if (hit) fillOrder(acc, o, L, o.forDay, 'Khớp LO'); else { o.status = 'cancelled'; o.reason = 'Hết phiên chưa khớp'; }
        changed = true;
      }
    }
    // tự cắt lỗ (nếu bật "lệnh cắt lỗ tự động" cho tài khoản thủ công)
    if (acc.autoStop && trading) {
      for (const p of P.positions(acc)) {
        if (p.stop == null || p.price == null || p.sellable <= 0 || p.price > p.stop) continue;
        if (acc.orders.some((o) => o.status === 'pending' && o.side === 'sell' && o.sym === p.sym && o.hz === p.hz)) continue;
        const ord = { id: 'o' + uid(), sym: p.sym, side: 'sell', hz: p.hz, qty: p.sellable, type: 'MP', limit: null, refPx: p.price, time: nowSec(), day: today, forDay: today, status: 'pending', src: 'Lệnh cắt lỗ tự động' };
        acc.orders.unshift(ord); fillOrder(acc, ord, p.price, today, 'Cắt lỗ tự động'); changed = true;
      }
    }
    if (changed) P.put(acc);
    return changed;
  };

  /* ========================= ĐƯỜNG TÀI SẢN (NAV) ========================= */
  // Dựng lại tài sản cuối mỗi phiên từ lịch sử khớp lệnh và giá đóng cửa (đúng cả khi ứng dụng tắt nhiều ngày)
  P.navSeries = (acc) => {
    const days = TD.days.filter((d) => d >= acc.startDay); if (!days.length) return [];
    const fills = [...acc.fills].sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : a.time - b.time));
    const syms = [...new Set(fills.map((f) => f.sym))];
    const closeAt = {}; syms.forEach((s) => { const b = MD.peek(s) || []; closeAt[s] = new Map(b.map((x) => [MD.iso(x.time), x.close])); });
    const qty = {}; const lastPx = {}; let cash = acc.initial; let k = 0; const out = [];
    const sleeve = Object.fromEntries(HZ_KEYS.map((h) => [h, { cash: acc.type === 'robot' ? acc.initial * acc.settings.alloc[h] / 100 : 0, q: {} }]));
    for (const d of days) {
      while (k < fills.length && fills[k].day <= d) {
        const f = fills[k++]; const v = f.qty * f.px; const s = sleeve[f.hz] || sleeve.medium;
        if (f.side === 'buy') { cash -= v + f.fee; qty[f.sym + '|' + f.hz] = (qty[f.sym + '|' + f.hz] || 0) + f.qty; s.cash -= v + f.fee; }
        else { cash += v - f.fee - f.tax; qty[f.sym + '|' + f.hz] = (qty[f.sym + '|' + f.hz] || 0) - f.qty; s.cash += v - f.fee - f.tax; }
        lastPx[f.sym] = f.px;
      }
      let mv = 0; const sv = Object.fromEntries(HZ_KEYS.map((h) => [h, sleeve[h].cash]));
      for (const [key, q] of Object.entries(qty)) {
        if (!q) continue; const [s, h] = key.split('|'); const c = closeAt[s] && closeAt[s].get(d); if (c) lastPx[s] = c;
        const v = q * (lastPx[s] || 0); mv += v; if (sv[h] != null) sv[h] += v;
      }
      out.push({ d, v: cash + mv, s: sv });
    }
    return out;
  };

  /* ========================= THỐNG KÊ & SO SÁNH ========================= */
  P.stats = (acc, hz) => {
    const tr = acc.trades.filter((t) => !hz || t.hz === hz); const pos = P.positions(acc, hz);
    const realized = tr.reduce((a, t) => a + t.pnl, 0); const unreal = pos.reduce((a, p) => a + p.pnl, 0);
    const wins = tr.filter((t) => t.pnl > 0);
    const base = acc.type === 'robot' && hz ? acc.initial * acc.settings.alloc[hz] / 100 : acc.initial;
    const eq = hz ? (acc.type === 'robot' ? P.equity(acc, hz) : null) : P.equity(acc);
    return {
      n: tr.length, win: tr.length ? (wins.length / tr.length) * 100 : null, avgRet: tr.length ? tr.reduce((a, t) => a + t.ret, 0) / tr.length : null,
      realized, unreal, total: realized + unreal, base, retPct: ((realized + unreal) / base) * 100, open: pos.length, eq,
      bestT: tr.length ? Math.max(...tr.map((t) => t.ret)) : null, worstT: tr.length ? Math.min(...tr.map((t) => t.ret)) : null,
      avgDays: tr.length ? tr.reduce((a, t) => a + t.days, 0) / tr.length : null,
    };
  };
  P.maxDD = (series) => { let pk = -Infinity, dd = 0; for (const x of series) { pk = Math.max(pk, x); dd = Math.min(dd, x / pk - 1); } return dd * 100; };

  /* ============================ ROBOT ============================ */
  // điều kiện Robot T+ lấy từ signals.js (một nơi duy nhất để sửa)
  const tplusSig = (bars) => Signals.tplusLast(bars);
  const upTo = (bars, day) => { let j = bars.length - 1; while (j >= 0 && MD.iso(bars[j].time) > day) j--; return j >= 0 ? bars.slice(0, j + 1) : []; };
  const barOn = (bars, day) => { for (let j = bars.length - 1; j >= 0; j--) { const d = MD.iso(bars[j].time); if (d === day) return bars[j]; if (d < day) return null; } return null; };
  const nextDay = (day) => { const D = TD.days; const i = D.indexOf(day); if (i >= 0 && i < D.length - 1) return D[i + 1]; const d = new Date(day + 'T00:00:00Z'); do { d.setUTCDate(d.getUTCDate() + 1); } while (d.getUTCDay() === 0 || d.getUTCDay() === 6); return d.toISOString().slice(0, 10); };

  // tài sản của 1 ngăn tại cuối phiên day (giá đóng cửa của phiên đó, không dùng giá về sau)
  function equityAt(acc, hz, day, data) {
    let v = acc.sleeveCash[hz];
    for (const l of acc.lots) {
      if (l.hz !== hz) continue; const b = upTo((data[l.sym] || {}).bars || [], day);
      v += l.qty * (b.length ? b[b.length - 1].close : l.px);
    }
    return v;
  }

  function robotLog(acc, day, msg, type = 'info', notify = true) {
    acc.log.unshift({ t: Date.now(), day, msg, type }); acc.log = acc.log.slice(0, 400);
    // chỉ báo về điện thoại các việc của phiên gần nhất (khi chạy bù nhiều phiên thì không báo dồn)
    const recent = !TD.lastClosed() || day >= TD.lastClosed();
    if (notify && recent) P.events.push({ acc, kind: 'robot', msg, type, day });
  }

  // Phần trong phiên D: khớp lệnh chờ ở giá mở cửa / khi chạm giá, và cắt lỗ khi giá thấp nhất chạm mức cắt lỗ.
  function robotIntraday(acc, day, data, final) {
    const rates = fee();
    // 1) lệnh bán (tín hiệu bán, hết thời gian giữ T+) ở giá mở cửa
    for (const o of acc.pending.filter((x) => x.side === 'sell' && x.forDay <= day)) {
      const b = barOn((data[o.sym] || {}).bars || [], day); if (!b) { if (final) o.forDay = nextDay(day); continue; }
      const lots = acc.lots.filter((l) => l.sym === o.sym && l.hz === o.hz); const q = lots.filter((l) => TD.between(l.day, day) >= 2).reduce((a, l) => a + l.qty, 0);
      if (!q) { if (!lots.length) acc.pending = acc.pending.filter((x) => x !== o); else if (final) o.forDay = nextDay(day); continue; }
      applyFill(acc, { side: 'sell', sym: o.sym, hz: o.hz, qty: q, px: b.open, day, time: nowSec(), why: o.why, rates });
      acc.pending = acc.pending.filter((x) => x !== o);
      robotLog(acc, day, `BÁN ${U.num(q, 0)} ${o.sym} giá ${U.price(b.open)} (${HZ[o.hz].abbr}) — ${o.why}`, 'warn');
    }
    // 2) lệnh mua giới hạn: khớp nếu giá mở cửa ≤ giá đặt, hoặc giá thấp nhất chạm giá đặt
    for (const o of acc.pending.filter((x) => x.side === 'buy' && x.forDay <= day)) {
      const b = barOn((data[o.sym] || {}).bars || [], day);
      let px = null; if (b) px = b.open <= o.limit ? b.open : b.low <= o.limit ? o.limit : null;
      if (px == null) { if (final || !b && day > o.forDay) { acc.pending = acc.pending.filter((x) => x !== o); robotLog(acc, day, `Huỷ lệnh mua ${o.sym} (${HZ[o.hz].abbr}): giá không về ≤ ${U.price(o.limit)}, không mua đuổi`, 'info', false); } continue; }
      const eq = equityAt(acc, o.hz, day, data);
      let q = lot100((eq * o.weight / 100) / px); const cashOk = lot100(acc.sleeveCash[o.hz] / (px * (1 + rates.fee)));
      q = Math.min(q, cashOk);
      acc.pending = acc.pending.filter((x) => x !== o);
      if (q < 100) { robotLog(acc, day, `Bỏ lệnh mua ${o.sym} (${HZ[o.hz].abbr}): ngăn vốn không đủ 1 lô`, 'info', false); continue; }
      applyFill(acc, { side: 'buy', sym: o.sym, hz: o.hz, qty: q, px, day, time: nowSec(), stop: o.stop, t1: o.t1, t2: o.t2, why: o.why, rates });
      robotLog(acc, day, `MUA ${U.num(q, 0)} ${o.sym} giá ${U.price(px)} (${HZ[o.hz].abbr}, ${U.num(o.weight, 0)}% ngăn) · cắt lỗ ${U.price(o.stop)} · MT1 ${U.price(o.t1)}`, 'ok');
    }
    // 3) cắt lỗ trong phiên (chỉ lô đã đủ T+2)
    const groups = {};
    for (const l of acc.lots) { const k = l.sym + '|' + l.hz; (groups[k] = groups[k] || []).push(l); }
    for (const [k, lots] of Object.entries(groups)) {
      const [sym, hz] = k.split('|'); const b = barOn((data[sym] || {}).bars || [], day); if (!b) continue;
      const ok = lots.filter((l) => TD.between(l.day, day) >= 2 && l.stop != null && b.low <= l.stop); if (!ok.length) continue;
      const stop = Math.max(...ok.map((l) => l.stop)); const q = ok.reduce((a, l) => a + l.qty, 0); const px = Math.min(b.open, stop);
      applyFill(acc, { side: 'sell', sym, hz, qty: q, px, day, time: nowSec(), why: 'Chạm cắt lỗ', rates });
      acc.cool = { ...(acc.cool || {}), [sym + '|' + hz]: day };
      acc.pending = acc.pending.filter((x) => !(x.side === 'sell' && x.sym === sym && x.hz === hz));
      robotLog(acc, day, `CẮT LỖ ${U.num(q, 0)} ${sym} giá ${U.price(px)} (${HZ[hz].abbr})`, 'err');
    }
  }

  // Phần cuối phiên D: dời cắt lỗ, quyết định bán/mua cho phiên sau (dùng dữ liệu đến hết phiên D)
  function robotClose(acc, day, data, index, tuned, app) {
    const S = acc.settings; const risk0 = { ...Agents.DEFAULT_RISK, ...((window.App && App.state && App.state.risk) || {}) };
    const idx = upTo(index, day); const nd = nextDay(day); const dec = {}; const C = Setups.cfg(app || window.App); const gates = {};
    // cơ bản doanh nghiệp: chỉ dùng số liệu hiện tại cho các phiên gần đây (≤ 10 phiên) — không áp ngược về quá khứ
    const recent = !TD.lastClosed() || TD.between(day, TD.lastClosed()) <= 10; const fas = {};
    const faFor = (sym) => { if (!recent || !window.FA) return false; if (fas[sym] !== undefined) return fas[sym]; const x = data[sym]; const r = dec[sym]; return (fas[sym] = x && x.fa && r ? FA.evaluate(x.fa, { bars: r.b, index: idx }) : null); };
    const gateFor = (sym) => { if (gates[sym] !== undefined) return gates[sym]; const r = dec[sym]; try { gates[sym] = r && r.d ? Setups.gate(r.d, Setups.scan(r.b, idx), idx, app || window.App, sym, faFor(sym)) : null; } catch (e) { gates[sym] = null; } return gates[sym]; };
    const decideFor = (sym, hz) => {
      if (dec[sym] !== undefined) return dec[sym];
      const x = data[sym]; if (!x || !x.bars) return (dec[sym] = null);
      const b = upTo(x.bars, day); if (b.length < 120 || MD.iso(b[b.length - 1].time) !== day) return (dec[sym] = null);
      const eq = equityAt(acc, hz || 'medium', day, data) || acc.initial / 4;
      try { dec[sym] = { b, d: Agents.decide(b, { index: idx, pe: x.pe, pb: x.pb, light: true, tuned, symbol: sym, risk: { ...risk0, capital: eq, maxWeight: S.maxWeight, maxPositions: S.maxPos[hz] } }) }; } catch (e) { dec[sym] = null; }
      return dec[sym];
    };
    // 1) dời cắt lỗ + tín hiệu bán cho vị thế đang giữ
    for (const p of P.positions(acc)) {
      const r = decideFor(p.sym, p.hz); if (!r || !r.d) continue;
      const hp = Agents.params(p.hz === 'tplus' ? 'short' : p.hz, tuned); const c = r.b[r.b.length - 1].close; const atr = r.d.atr;
      const trail = c - (p.hz === 'tplus' ? 1.5 : hp.stopAtr) * atr;
      p.lots.forEach((l) => { const L = acc.lots.find((x) => x.id === l.id); if (L && atr) L.stop = Math.max(L.stop ?? -Infinity, MD.round(trail, 'HOSE', 'down')); });
      // cảnh báo phân phối/bán (mẫu hình đã kiểm định) -> siết cắt lỗ còn 1 ATR dưới giá đóng cửa
      const gp = gateFor(p.sym);
      if (gp && gp.distWarn && gp.distWarn.some((a) => a.ev && a.ev.edgeOk) && atr) {
        const tight = MD.round(c - atr, 'HOSE', 'down'); let moved = false;
        p.lots.forEach((l) => { const L = acc.lots.find((x) => x.id === l.id); if (L && (L.stop ?? -Infinity) < tight) { L.stop = tight; moved = true; } });
        if (moved) robotLog(acc, day, `Siết cắt lỗ ${p.sym} (${HZ[p.hz].abbr}) lên ${U.price(tight)} do ${gp.distWarn.map((a) => a.s.name).join(', ')}`, 'warn');
      }
      if (acc.pending.some((o) => o.side === 'sell' && o.sym === p.sym && o.hz === p.hz)) continue;
      let why = null;
      if (p.hz === 'tplus') { const t = tplusSig(r.b); if (t.sell) why = 'Tín hiệu bán T+ (MACD dưới tín hiệu, giá thủng MA20)'; else if (TD.between(p.firstDay, day) >= S.tplusMaxHold) why = `Giữ đủ ${S.tplusMaxHold} phiên (T+)`; }
      else { const h = r.d.horizons[p.hz]; if (h && h.score <= hp.exit) why = `Hội đồng ${h.abbr} hạ xuống ${h.action} (${h.score100}/100)`; }
      if (why) { acc.pending.push({ id: uid(), side: 'sell', sym: p.sym, hz: p.hz, forDay: nd, why }); robotLog(acc, day, `Đặt BÁN ${p.sym} (${HZ[p.hz].abbr}) phiên ${nd.split('-').reverse().slice(0, 2).join('/')} — ${why}`, 'warn'); }
    }
    // 2) chọn mã mua mới cho từng ngăn
    const universe = Object.keys(data).filter((s) => !U.isIndex(s));
    // tổng giá trị đang giữ + đang chờ mua của từng mã (mọi ngăn) để giới hạn tập trung
    const accEq = HZ_KEYS.reduce((a, k) => a + equityAt(acc, k, day, data), 0); const symVal = {};
    for (const l of acc.lots) { const b = upTo((data[l.sym] || {}).bars || [], day); symVal[l.sym] = (symVal[l.sym] || 0) + l.qty * (b.length ? b[b.length - 1].close : l.px); }
    for (const o of acc.pending.filter((x) => x.side === 'buy')) symVal[o.sym] = (symVal[o.sym] || 0) + equityAt(acc, o.hz, day, data) * o.weight / 100;
    const cooling = (sym, hz) => { const d0 = (acc.cool || {})[sym + '|' + hz]; return d0 && TD.between(d0, day) < (S.cooldown ?? 5); };
    for (const hz of HZ_KEYS) {
      const held = new Set(acc.lots.filter((l) => l.hz === hz).map((l) => l.sym));
      const pend = acc.pending.filter((o) => o.hz === hz && o.side === 'buy');
      let slots = S.maxPos[hz] - held.size - pend.length; if (slots <= 0 || S.alloc[hz] <= 0) continue;
      const cands = [];
      for (const sym of universe) {
        if (held.has(sym) || pend.some((o) => o.sym === sym) || cooling(sym, hz)) continue;
        if ((symVal[sym] || 0) >= accEq * (S.maxSymbolPct ?? 20) / 100) continue;
        const r = decideFor(sym, hz); if (!r || !r.d) continue;
        if (hz === 'tplus') {
          const t = tplusSig(r.b); const h = r.d.horizons.short; if (!h || !t.buy || t.prev) continue;
          const val = MD.avgValue(r.b, 20); const c = r.b[r.b.length - 1].close;
          if (val < Screener.RULES.short.minValue || -h.plan.stopPct > 7 || (r.d.market.score != null && r.d.market.score < -30)) continue;
          if (C.on) { // chỉ vào lệnh T+ khi tín hiệu T+ đã được kiểm định có lợi thế và không có cảnh báo phân phối
            const g = gateFor(sym); const e = g ? Setups.evidence('tplus', g.mkt, U.store.get('setupStats', null), C.minN) : null;
            if (!g || !e || !e.edgeOk || e.win < Setups.winNeed(C, 'short') || g.distWarn.length || (g.mktDist != null && g.mktDist >= C.maxMktDist)) continue;
          }
          cands.push({ sym, score: h.score, limit: c * 1.01, stop: Math.max(h.plan.stop, c * 0.95), t1: h.plan.t1, t2: h.plan.t2, w: Math.max(10, Math.min(S.maxWeight, h.size ? h.size.rawWeight || 20 : 20)), why: `Tín hiệu mua T+ (MACD trên tín hiệu, giá trên MA20, KL ${U.num(t.rvol || 0, 2)}× TB) · NH ${h.score100}/100` });
        } else {
          const h = r.d.horizons[hz]; if (!h) continue;
          const ck = Screener.check(hz, r.b, r.d, h, C.on ? gateFor(sym) : null, faFor(sym)); if (!ck.pass) continue;
          cands.push({ sym, score: h.score, limit: h.plan.buyHigh, stop: h.plan.stop, t1: h.plan.t1, t2: h.plan.t2, w: Math.min(S.maxWeight, h.size ? h.size.weight : 0), why: `Đạt quy tắc ${h.abbr} · ${h.action} ${h.score100}/100` });
        }
      }
      cands.sort((a, b) => b.score - a.score);
      for (const c of cands.slice(0, slots)) {
        if (!(c.w > 0)) continue;
        const room = accEq * (S.maxSymbolPct ?? 20) / 100 - (symVal[c.sym] || 0); const sleeveEq = equityAt(acc, hz, day, data);
        c.w = Math.min(c.w, (room / sleeveEq) * 100); if (c.w < 3) continue;
        symVal[c.sym] = (symVal[c.sym] || 0) + sleeveEq * c.w / 100;
        c.limit = MD.round(c.limit, 'HOSE', 'down'); c.stop = MD.round(c.stop, 'HOSE', 'down');
        acc.pending.push({ id: uid(), side: 'buy', sym: c.sym, hz, forDay: nd, limit: c.limit, weight: c.w, stop: c.stop, t1: c.t1, t2: c.t2, why: c.why });
        robotLog(acc, day, `Đặt MUA ${c.sym} (${HZ[hz].abbr}) phiên ${nd.split('-').reverse().slice(0, 2).join('/')}: giá ≤ ${U.price(c.limit)}, ${U.num(c.w, 0)}% ngăn — ${c.why}`, 'info');
      }
    }
  }

  // Chạy Robot: xử lý các phiên đã kết thúc chưa xử lý, rồi phần trong phiên hôm nay (nếu đang giao dịch)
  P.robotRun = async (acc, app, { onProgress } = {}) => {
    if (DataAPI.demo || P.busy) return false;
    P.busy = true;
    try {
      const index = await MD.daily('VNINDEX', { minFresh: 30 }); TD.set(index);
      const tuned = Optimizer.get();
      let syms = await Screener.universe(acc.settings.scope, app);
      syms = [...new Set([...syms.slice(0, 45), ...acc.lots.map((l) => l.sym), ...acc.pending.map((o) => o.sym)])];
      const data = await MD.many(syms, async (s) => ({ bars: await MD.daily(s, { minFresh: 20 }), ...(await MD.ratios(s)), fa: window.FA ? await FA.get(s).catch(() => null) : null }), (k, n) => onProgress && onProgress('Tải giá & báo cáo tài chính', k, n));
      const closed = TD.lastClosed();
      if (!acc.lastDay) { // tài khoản mới: quyết định trên giá đóng cửa phiên bắt đầu, lệnh đầu tiên cho phiên sau
        const d0 = acc.firstDecisionDay && acc.firstDecisionDay <= closed ? TD.days.filter((d) => d <= acc.firstDecisionDay).pop() : closed;
        robotClose(acc, d0, data, index, tuned, app); acc.lastDay = d0;
        robotLog(acc, d0, `Robot bắt đầu với ${U.num(acc.initial / 1e6, 0)} triệu: T+ ${acc.settings.alloc.tplus}% · NH ${acc.settings.alloc.short}% · TH ${acc.settings.alloc.medium}% · DH ${acc.settings.alloc.long}%`, 'info', false);
      }
      const todo = TD.days.filter((d) => d > acc.lastDay && d <= closed);
      let k = 0;
      for (const d of todo) {
        robotIntraday(acc, d, data, true); robotClose(acc, d, data, index, tuned, app); acc.lastDay = d;
        if (onProgress) onProgress(`Phiên ${d.split('-').reverse().join('/')}`, ++k, todo.length);
        if (k % 3 === 0) await new Promise((r) => setTimeout(r, 0));
      }
      const today = TD.today();
      if (today > acc.lastDay && U.isTradingTime() && TD.days.includes(today)) robotIntraday(acc, today, data, false);
      acc.checked = Date.now();
      P.put(acc);
      return true;
    } finally { P.busy = false; }
  };

  // Gọi định kỳ từ ứng dụng: khớp lệnh tài khoản thủ công, chạy robot; trả về sự kiện mới để báo
  P.tick = async (app, { robot = true, force = false } = {}) => {
    if (DataAPI.demo) return [];
    for (const a of P.accounts().filter((x) => x.type === 'manual')) { try { await P.processManual(a); } catch (e) { console.warn('paper manual', e); } }
    // Robot: trong giờ giao dịch tối đa 1 lần/phút; ngoài giờ chỉ chạy khi có phiên mới kết thúc chưa xử lý
    const due = force || (U.isTradingTime() ? Date.now() - (P._lastRobot || 0) > 60e3 : P.accounts().some((a) => a.type === 'robot' && (!a.lastDay || (TD.lastClosed() && a.lastDay < TD.lastClosed()))));
    if (robot && due) {
      P._lastRobot = Date.now();
      for (const a of P.accounts().filter((x) => x.type === 'robot')) { try { await P.robotRun(P.get(a.id), app); } catch (e) { console.warn('robot', e); } }
    }
    const ev = P.events; P.events = []; return ev;
  };

  window.Paper = P;
})();
