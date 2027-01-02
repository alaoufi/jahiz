import { APP_ID, CLIP_ID } from '@/lib/apns'

export const dynamic = 'force-dynamic'
/** ملف ربط الموقع بتطبيق الآيفون وبالـ App Clip: أبل تقرؤه لتفتح الرمز الممسوح في التطبيق.
 *  لا يُنشر قبل إضافة APPLE_TEAM_ID */
export function GET() {
  const team = process.env.APPLE_TEAM_ID
  if (!team) return new Response('Not found', { status: 404 })
  return Response.json({
    appclips: { apps: [`${team}.${CLIP_ID}`] },
    applinks: { details: [{ appIDs: [`${team}.${APP_ID}`], components: [{ '/': '/me*' }, { '/': '/o/*' }] }] },
  }, { headers: { 'Cache-Control': 'public, max-age=3600' } })
}
