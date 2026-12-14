/* =====================================================================
 * LỚP DỮ LIỆU  —  mọi lệnh gọi API nằm ở đây
 * ---------------------------------------------------------------------
 * Nguồn: API công khai của VNDirect (dchart + finfo). Muốn đổi nguồn dữ
 * liệu, chỉ cần viết lại các hàm trong file này sao cho trả về đúng dạng:
 *   candles()  -> [{ time, open, high, low, close, volume }]  (giá theo đồng)
 *   quote()    -> { ref, ceil, floor, open, high, low, close, change, pct, volume, value, ... }
 * Nếu không kết nối được, ứng dụng tự chuyển sang DỮ LIỆU MẪU để vẫn chạy.
 * ===================================================================== */
(function () {
  const CFG = window.APP_CONFIG;
  const D = { demo: false };
  const cache = new Map();
  const listeners = [];
  let lastFail = 0;
  let preferProxy = false;
  let proxyAlive = true;
  const canProxy = /^https?:$/.test(location.protocol); // đang chạy qua server.py

  D.onStatus = (cb) => listeners.push(cb);
  const emit = () => listeners.forEach((cb) => { try { cb(D.demo); } catch (e) { console.error(e); } });

  /* ---------- Gọi mạng ---------- */
  async function fetchText(url, ms = 15000) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), ms);
    try {
      const r = await fetch(url, { signal: ctl.signal });
      if (!r.ok) { const e = new Error('HTTP ' + r.status); e.http = r.status; throw e; }
      return await r.text();
    } finally { clearTimeout(timer); }
  }

  async function getJSON(url, ttlSec = 0) {
    if (ttlSec && cache.has(url)) {
      const c = cache.get(url);
      if (Date.now() - c.t < ttlSec * 1000) return c.data;
    }
    let ways = ['direct'];
    if (canProxy && proxyAlive && CFG.proxyMode !== 'never') ways = CFG.proxyMode === 'always' || preferProxy ? ['proxy'] : ['direct', 'proxy'];
    let text; const errs = [];
    for (const w of ways) {
      try {
        text = await fetchText(w === 'direct' ? url : '/proxy?url=' + encodeURIComponent(url));
        if (w === 'proxy' && ways.length > 1) preferProxy = true;
        errs.length = 0; break;
      } catch (e) {
        if (w === 'proxy' && e.http === 404) proxyAlive = false; // không chạy qua server.py
        errs.push(e);
      }
    }
    if (errs.length) throw errs[0];
    let data;
    try { data = JSON.parse(text); } catch (e) { const er = new Error('Phản hồi không phải JSON: ' + text.slice(0, 80)); er.bad = true; throw er; }
    if (ttlSec) cache.set(url, { t: Date.now(), data });
    return data;
  }
  D.getJSON = getJSON;

  const isNetErr = (e) => e && (e.name === 'TypeError' || e.name === 'AbortError' || (e.http && e.http >= 500));

  // Thử dữ liệu thật; lỗi mạng -> dùng dữ liệu mẫu (nếu cho phép)
  async function live(fn, demoFn) {
    if (D.demo && Date.now() - lastFail < 60000) return demoFn();
    try {
      const r = await fn();
      if (D.demo) { D.demo = false; emit(); }
      return r;
    } catch (e) {
      if (!CFG.allowDemoData || !isNetErr(e)) throw e;
      lastFail = Date.now();
      if (!D.demo) { D.demo = true; emit(); }
      return demoFn();
    }
  }

  const F = () => CFG.api.finfo;
  const roundP = (v, sym) => (v == null ? null : U.isIndex(sym) ? Math.round(v * 100) / 100 : Math.round(v * 1000));
  const isoToTs = (s) => { const [y, m, d] = String(s).slice(0, 10).split('-').map(Number); return Date.UTC(y, m - 1, d) / 1000; };
  const isoDaysAgo = (n) => { const d = new Date(Date.now() - n * 86400000); return d.toISOString().slice(0, 10); };

  /* ---------- Nến giá ---------- */
  // res: '1','5','15','60','D','W','M'  (W, M được gộp từ nến ngày)
  const RES = {
    '1': { api: '1', days: 6 }, '5': { api: '5', days: 40 }, '15': { api: '15', days: 120 },
    '60': { api: '60', days: 420 }, 'D': { api: 'D', days: 0 }, 'W': { api: 'D', days: 0, agg: 'W' }, 'M': { api: 'D', days: 0, agg: 'M' },
  };
  D.RES = RES;

  function parseHistory(j, symbol, intraday) {
    if (!j || j.s !== 'ok' || !Array.isArray(j.t) || !j.t.length) return [];
    const out = [];
    const isIdx = U.isIndex(symbol);
    for (let i = 0; i < j.t.length; i++) {
      const c = j.c[i];
      if (c == null) continue;
      let o = j.o[i] || c, h = j.h[i] || Math.max(o, c), l = j.l[i] || Math.min(o, c);
      const bar = {
        time: intraday ? j.t[i] + 7 * 3600 : j.t[i], // dời giờ intraday sang giờ VN
        open: isIdx ? o : Math.round(o * 1000), high: isIdx ? h : Math.round(h * 1000),
        low: isIdx ? l : Math.round(l * 1000), close: isIdx ? c : Math.round(c * 1000),
        volume: j.v ? j.v[i] || 0 : 0,
      };
      bar.high = Math.max(bar.high, bar.open, bar.close); bar.low = Math.min(bar.low, bar.open, bar.close);
      if (out.length && out[out.length - 1].time >= bar.time) { if (out[out.length - 1].time === bar.time) out[out.length - 1] = bar; continue; }
      out.push(bar);
    }
    return out;
  }

  function aggregate(bars, unit) {
    const out = []; let cur = null, key = null;
    for (const b of bars) {
      const d = new Date(b.time * 1000);
      const k = unit === 'W' ? b.time - ((d.getUTCDay() + 6) % 7) * 86400 : Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) / 1000;
      if (k !== key) {
        if (cur) out.push(cur);
        key = k; cur = { time: k, open: b.open, high: b.high, low: b.low, close: b.close, volume: b.volume };
      } else {
        cur.high = Math.max(cur.high, b.high); cur.low = Math.min(cur.low, b.low); cur.close = b.close; cur.volume += b.volume;
      }
    }
    if (cur) out.push(cur);
    return out;
  }
  D.aggregate = aggregate;

  D.candles = async (symbol, res = 'D', opts = {}) => {
    symbol = symbol.toUpperCase();
    const spec = RES[res] || RES.D;
    const now = Math.floor(Date.now() / 1000);
    const from = opts.from || (spec.days ? now - spec.days * 86400 : 946684800);
    const url = `${CFG.api.dchart}/history?resolution=${spec.api}&symbol=${encodeURIComponent(symbol)}&from=${from}&to=${now + 86400}`;
    const j = await live(() => getJSON(url, opts.ttl || 0), () => Demo.history(symbol, spec.api, from, now));
    let bars = parseHistory(j, symbol, spec.api !== 'D');
    if (spec.agg) bars = aggregate(bars, spec.agg);
    return bars;
  };

  /* ---------- Giá hiện tại, trần / sàn / tham chiếu ---------- */
  function mapQuote(x) {
    const s = x.code;
    return {
      symbol: s, date: x.date, time: x.time, exchange: x.floor,
      ref: roundP(x.basicPrice, s), ceil: roundP(x.ceilingPrice, s), floor: roundP(x.floorPrice, s),
      open: roundP(x.open, s), high: roundP(x.high, s), low: roundP(x.low, s), close: roundP(x.close, s),
      avg: roundP(x.average, s), change: roundP(x.change, s), pct: x.pctChange,
      volume: x.nmVolume, value: x.nmValue, ptVolume: x.ptVolume, ptValue: x.ptValue,
    };
  }

  // Chỉ số: lấy từ 2 nến ngày gần nhất
  async function indexQuote(symbol) {
    const bars = await D.candles(symbol, 'D', { from: Math.floor(Date.now() / 1000) - 20 * 86400, ttl: 15 });
    if (!bars.length) return null;
    const b = bars[bars.length - 1], p = bars.length > 1 ? bars[bars.length - 2] : b;
    return { symbol, close: b.close, ref: p.close, change: b.close - p.close, pct: ((b.close - p.close) / p.close) * 100, open: b.open, high: b.high, low: b.low, volume: b.volume, date: U.date(b.time) };
  }

  D.quote = async (symbol) => {
    symbol = symbol.toUpperCase();
    if (U.isIndex(symbol)) return indexQuote(symbol);
    const url = `${F()}/stock_prices?sort=date:desc&q=code:${symbol}&size=1`;
    const j = await live(() => getJSON(url, 10), () => Demo.quote(symbol));
    const x = j && j.data && j.data[0];
    return x ? mapQuote(x) : null;
  };

  D.quotes = async (symbols) => {
    const syms = [...new Set(symbols.map((s) => s.toUpperCase()))];
    const idx = syms.filter(U.isIndex), stk = syms.filter((s) => !U.isIndex(s));
    const out = {};
    await Promise.all(idx.map(async (s) => { try { out[s] = await indexQuote(s); } catch (e) { /* bỏ qua */ } }));
    for (let i = 0; i < stk.length; i += 40) {
      const part = stk.slice(i, i + 40);
      const url = `${F()}/stock_prices?sort=date:desc&q=code:${part.join(',')}~date:gte:${isoDaysAgo(12)}&size=${part.length * 10}`;
      try {
        const j = await live(() => getJSON(url, 10), () => ({ data: part.map((s) => Demo.quote(s).data[0]) }));
        for (const x of (j.data || [])) if (!out[x.code]) out[x.code] = mapQuote(x);
      } catch (e) { console.warn('quotes', e); }
    }
    return out;
  };

  /* ---------- Khối ngoại ---------- */
  D.foreign = async (symbol, size = 30) => {
    const url = `${F()}/foreigns?q=code:${symbol}&sort=tradingDate:desc&size=${size}`;
    const j = await live(() => getJSON(url, 60), () => Demo.foreign(symbol, size));
    return (j.data || []).map((x) => ({
      date: x.tradingDate, buyVol: x.buyVol, sellVol: x.sellVol, netVol: x.netVol,
      buyVal: x.buyVal, sellVal: x.sellVal, netVal: x.netVal, totalRoom: x.totalRoom, currentRoom: x.currentRoom,
    }));
  };

  /* ---------- Chỉ số tài chính & định giá ---------- */
  const RATIO_CODES = ['PRICE_TO_EARNINGS', 'PRICE_TO_BOOK', 'MARKETCAP', 'EPS_TR', 'BVPS_CR'];
  D.ratios = async (symbol) => {
    const url = `${F()}/ratios/latest?filter=ratioCode:${RATIO_CODES.join(',')}&where=code:${symbol}&order=reportDate&fields=ratioCode,value`;
    const j = await live(() => getJSON(url, 600), () => Demo.ratios(symbol));
    const m = {}; (j.data || []).forEach((x) => { m[x.ratioCode] = x.value; });
    return { pe: m.PRICE_TO_EARNINGS, pb: m.PRICE_TO_BOOK, marketCap: m.MARKETCAP, eps: m.EPS_TR, bvps: m.BVPS_CR };
  };

  // Lịch sử P/E hoặc P/B theo ngày -> [{time, value}] tăng dần
  D.ratioHistory = async (symbol, code) => {
    const url = `${F()}/ratios?q=code:${symbol}~ratioCode:${code}&sort=reportDate:desc&size=4000&fields=reportDate,value`;
    const j = await live(() => getJSON(url, 3600), () => Demo.ratioHistory(symbol, code));
    return (j.data || []).filter((x) => x.value != null && isFinite(x.value))
      .map((x) => ({ time: isoToTs(x.reportDate), value: x.value })).sort((a, b) => a.time - b.time);
  };

  /* ---------- Thông tin doanh nghiệp, sự kiện ---------- */
  D.stockInfo = async (symbol) => {
    if (U.isIndex(symbol)) return { code: symbol, floor: 'INDEX', shortName: symbol, companyName: 'Chỉ số ' + symbol };
    const url = `${F()}/stocks?q=code:${symbol}`;
    const j = await live(() => getJSON(url, 3600), () => Demo.stockInfo(symbol));
    return (j.data && j.data[0]) || null;
  };
  D.profile = async (symbol) => {
    const url = `${F()}/company_profiles?q=code:${symbol}`;
    const j = await live(() => getJSON(url, 3600), () => ({ data: [] }));
    return (j.data && j.data[0]) || null;
  };
  D.events = async (symbol) => {
    const url = `${F()}/events?q=code:${symbol}&sort=effectiveDate:desc&size=60`;
    const j = await live(() => getJSON(url, 3600), () => ({ data: [] }));
    // bỏ bản ghi tiếng Anh và các ngày sai (quá xa trong tương lai)
    const limit = new Date(Date.now() + 400 * 86400000).toISOString().slice(0, 10);
    return (j.data || []).filter((x) => (!x.locale || x.locale === 'VN') && (x.effectiveDate || x.disclosureDate || '') <= limit);
  };
  D.indexMembers = async (indexCode) => {
    const url = `${F()}/stocks?q=indexCode:${indexCode}&size=200&fields=code`;
    try {
      const j = await live(() => getJSON(url, 3600), () => ({ data: CFG.vn30Fallback.map((code) => ({ code })) }));
      const list = (j.data || []).map((x) => x.code);
      return list.length ? list.sort() : CFG.vn30Fallback;
    } catch (e) { return CFG.vn30Fallback; }
  };

  /* ---------- Tìm mã ---------- */
  let allStocks = U.store.get('allStocks', null);
  D.loadAllStocks = async () => {
    if (allStocks && allStocks.day === U.todayISO() && allStocks.list.length > 100) return allStocks.list;
    try {
      const url = `${F()}/stocks?q=type:stock~status:listed&size=3000&fields=code,shortName,companyName,floor`;
      const j = await getJSON(url);
      const list = (j.data || []).map((x) => ({ s: x.code, n: x.shortName || x.companyName || '', e: x.floor }));
      if (list.length) { allStocks = { day: U.todayISO(), list }; U.store.set('allStocks', allStocks); }
    } catch (e) { /* giữ bản cũ */ }
    return allStocks ? allStocks.list : [];
  };
  D.search = async (q) => {
    q = String(q || '').trim().toUpperCase();
    if (!q) return [];
    const norm = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toUpperCase();
    const nq = norm(q);
    const idx = CFG.tapeIndices.map((x) => ({ s: x.symbol, n: x.label, e: 'INDEX' }));
    const list = [...idx, ...((allStocks && allStocks.list) || Demo.symbols().map((s) => ({ s, n: '', e: '' })))];
    const starts = list.filter((x) => x.s.startsWith(q));
    const inName = list.filter((x) => !x.s.startsWith(q) && x.n && norm(x.n).includes(nq));
    let res = [...starts.sort((a, b) => a.s.length - b.s.length || a.s.localeCompare(b.s)), ...inName].slice(0, 12);
    if (res.length < 3 && !D.demo) {
      try {
        const j = await getJSON(`${CFG.api.dchart}/search?limit=10&query=${encodeURIComponent(q)}&type=&exchange=`, 300);
        for (const x of j || []) if (!res.find((r) => r.s === x.symbol)) res.push({ s: x.symbol, n: x.description, e: x.exchange });
      } catch (e) { /* bỏ qua */ }
    }
    return res.slice(0, 12);
  };

  /* =====================================================================
   * DỮ LIỆU MẪU (chỉ dùng khi mất kết nối) — sinh ngẫu nhiên có định hướng
   * theo mã để mỗi lần mở cùng một mã sẽ ra cùng một chuỗi giá.
   * ===================================================================== */
  const Demo = {
    seed(s) { let h = 2166136261; for (const ch of s) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; },
    rng(seed) { let a = seed; return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; },
    symbols() { return [...new Set([...CFG.watchlist, ...CFG.vn30Fallback])]; },
    daily(symbol) {
      Demo._d = Demo._d || {};
      if (Demo._d[symbol]) return Demo._d[symbol];
      const isIdx = U.isIndex(symbol);
      const rnd = Demo.rng(Demo.seed(symbol));
      let p = isIdx ? 900 + rnd() * 600 : 10 + rnd() * 80; // nghìn đồng
      const vol0 = isIdx ? 4e8 : 5e5 + rnd() * 8e6;
      const out = { t: [], o: [], h: [], l: [], c: [], v: [], s: 'ok' };
      let drift = 0;
      const start = Date.UTC(2018, 0, 2) / 1000, end = Math.floor(Date.now() / 1000);
      for (let t = start; t <= end; t += 86400) {
        const wd = new Date(t * 1000).getUTCDay(); if (wd === 0 || wd === 6) continue;
        if (rnd() < 0.02) drift = (rnd() - 0.5) * 0.004;
        const o = p * (1 + (rnd() - 0.5) * 0.01);
        const c = Math.max(0.5, o * (1 + drift + (rnd() - 0.5) * 0.04));
        const h = Math.max(o, c) * (1 + rnd() * 0.015), l = Math.min(o, c) * (1 - rnd() * 0.015);
        const r2 = (x) => Math.round(x * (isIdx ? 100 : 20)) / (isIdx ? 100 : 20);
        out.t.push(t); out.o.push(r2(o)); out.h.push(r2(h)); out.l.push(r2(l)); out.c.push(r2(c));
        out.v.push(Math.round(vol0 * (0.4 + rnd() * 1.6) * (1 + Math.abs(c - o) / o * 20)));
        p = c;
      }
      Demo._d[symbol] = out;
      return out;
    },
    history(symbol, res, from, to) {
      const d = Demo.daily(symbol);
      if (res === 'D') {
        const r = { t: [], o: [], h: [], l: [], c: [], v: [], s: 'ok' };
        d.t.forEach((t, i) => { if (t >= from && t <= to + 86400) ['t', 'o', 'h', 'l', 'c', 'v'].forEach((k) => r[k].push(d[k][i])); });
        return r;
      }
      // Nến trong ngày: chia nhỏ từng nến ngày
      const step = Number(res) * 60;
      const rnd = Demo.rng(Demo.seed(symbol + res));
      const r = { t: [], o: [], h: [], l: [], c: [], v: [], s: 'ok' };
      d.t.forEach((t, i) => {
        if (t < from - 86400) return;
        const sessions = [[2 * 3600 + 15 * 60, 4 * 3600 + 30 * 60], [6 * 3600, 7 * 3600 + 45 * 60]]; // giờ UTC
        const n = sessions.reduce((a, s) => a + Math.floor((s[1] - s[0]) / step), 0);
        let p = d.o[i]; const target = d.c[i]; let k = 0;
        for (const [a, b] of sessions) {
          for (let x = t + a; x < t + b; x += step) {
            k++;
            const o = p, c = k === n ? target : p + (target - p) / (n - k + 1) + (rnd() - 0.5) * (d.h[i] - d.l[i]) * 0.25;
            const cc = Math.min(d.h[i], Math.max(d.l[i], c));
            r.t.push(x); r.o.push(o); r.c.push(cc);
            r.h.push(Math.min(d.h[i], Math.max(o, cc) + rnd() * (d.h[i] - d.l[i]) * 0.1));
            r.l.push(Math.max(d.l[i], Math.min(o, cc) - rnd() * (d.h[i] - d.l[i]) * 0.1));
            r.v.push(Math.round(d.v[i] / n * (0.3 + rnd() * 1.4)));
            p = cc;
          }
        }
      });
      return r;
    },
    quote(symbol) {
      const d = Demo.daily(symbol); const n = d.t.length - 1;
      const ref = d.c[n - 1], c = d.c[n];
      const tick = (x) => Math.round(x * 20) / 20;
      return { data: [{ code: symbol, date: new Date(d.t[n] * 1000).toISOString().slice(0, 10), time: '14:45:00', floor: 'HOSE',
        basicPrice: ref, ceilingPrice: tick(ref * 1.07), floorPrice: tick(ref * 0.93), open: d.o[n], high: d.h[n], low: d.l[n], close: c,
        average: (d.h[n] + d.l[n] + c) / 3, change: Math.round((c - ref) * 100) / 100, pctChange: ((c - ref) / ref) * 100, nmVolume: d.v[n], nmValue: d.v[n] * c * 1000 }] };
    },
    foreign(symbol, size) {
      const rnd = Demo.rng(Demo.seed(symbol + 'nn'));
      const d = Demo.daily(symbol); const n = d.t.length;
      return { data: Array.from({ length: size }, (_, k) => {
        const i = n - 1 - k; const buy = Math.round(d.v[i] * rnd() * 0.2), sell = Math.round(d.v[i] * rnd() * 0.2);
        return { tradingDate: new Date(d.t[i] * 1000).toISOString().slice(0, 10), buyVol: buy, sellVol: sell, netVol: buy - sell,
          buyVal: buy * d.c[i] * 1000, sellVal: sell * d.c[i] * 1000, netVal: (buy - sell) * d.c[i] * 1000, totalRoom: 4e8, currentRoom: 1.5e8 };
      }) };
    },
    ratios(symbol) {
      const rnd = Demo.rng(Demo.seed(symbol + 'r')); const q = Demo.quote(symbol).data[0];
      const pe = 6 + rnd() * 18, pb = 0.8 + rnd() * 3;
      return { data: [{ ratioCode: 'PRICE_TO_EARNINGS', value: pe }, { ratioCode: 'PRICE_TO_BOOK', value: pb },
        { ratioCode: 'MARKETCAP', value: q.close * 1000 * 6e8 }, { ratioCode: 'EPS_TR', value: (q.close * 1000) / pe }, { ratioCode: 'BVPS_CR', value: (q.close * 1000) / pb }] };
    },
    ratioHistory(symbol, code) {
      const d = Demo.daily(symbol); const r = Demo.ratios(symbol).data.find((x) => x.ratioCode === code);
      const last = d.c[d.c.length - 1];
      return { data: d.t.slice(-1500).map((t, k, arr) => ({ reportDate: new Date(t * 1000).toISOString().slice(0, 10), value: (r ? r.value : 10) * d.c[d.c.length - arr.length + k] / last })) };
    },
    stockInfo(symbol) { return { data: [{ code: symbol, floor: 'HOSE', shortName: symbol, companyName: 'Dữ liệu mẫu ' + symbol, indexCode: CFG.vn30Fallback.includes(symbol) ? 'VN30' : '' }] }; },
  };
  D.Demo = Demo;

  window.DataAPI = D;
})();
