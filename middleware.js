// Routing Middleware (framework-agnostic, Vercel Edge).
// Root subdomain own.yfarchstudio.web.id langsung menampilkan alat owner;
// rewrite di vercel.json kalah dari index.html filesystem, middleware jalan
// sebelum cache/filesystem. Domain utama tidak disentuh.
export const config = { matcher: '/' };

export default function middleware(request) {
  const url = new URL(request.url);
  const host = (request.headers.get('host') || url.hostname || '').toLowerCase();
  if (host === 'own.yfarchstudio.web.id' && url.pathname === '/') {
    const dest = new URL('/plugins/admin-order', url.origin);
    return new Response(null, {
      status: 200,
      headers: {
        'x-middleware-rewrite': dest.toString(),
        'X-Robots-Tag': 'noindex, nofollow',
        'Cache-Control': 'no-store',
      },
    });
  }
  return new Response(null, { headers: { 'x-middleware-next': '1' } });
}
