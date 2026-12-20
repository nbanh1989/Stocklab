// Trạm trung chuyển dữ liệu khi ứng dụng được đăng trên Netlify (dự phòng khi trình duyệt
// không gọi thẳng được API VNDirect). Chỉ cho phép 2 máy chủ dữ liệu, giống server.py.
const ALLOWED = new Set(['dchart-api.vndirect.com.vn', 'api-finfo.vndirect.com.vn', 'services.entrade.com.vn']);
export default async (req) => {
  const target = new URL(req.url).searchParams.get('url') || '';
  let host = '';
  try { host = new URL(target).hostname; } catch (e) { /* địa chỉ sai */ }
  if (!target.startsWith('https://') || !ALLOWED.has(host)) return new Response('Host not allowed', { status: 403 });
  try {
    const r = await fetch(target, { headers: { 'User-Agent': 'Mozilla/5.0 (StockLab proxy)', Accept: 'application/json, text/plain, */*' } });
    return new Response(await r.text(), { status: r.status, headers: { 'Content-Type': r.headers.get('content-type') || 'application/json', 'Cache-Control': 'no-store' } });
  } catch (e) {
    return new Response('Upstream error', { status: 502 });
  }
};
export const config = { path: '/proxy' };
