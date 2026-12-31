import { readDeviceKey } from '@/lib/auth'
import { fail } from '@/lib/http'

export function GET(req: Request) {
  const k = new URL(req.url).searchParams.get('k') ?? ''
  if (!readDeviceKey(k)) return fail(404, 'غير موجود.')
  return Response.json({
    name: 'رمزي في رِنّ', short_name: 'رمزي', lang: 'ar', dir: 'rtl', start_url: `/me?k=${k}`, scope: '/',
    display: 'standalone', background_color: '#16302B', theme_color: '#16302B',
    icons: [192, 512].map((n) => ({ src: `/icon-${n}.png`, sizes: `${n}x${n}`, type: 'image/png' })),
  }, { headers: { 'Content-Type': 'application/manifest+json', 'Cache-Control': 'private, no-store' } })
}
