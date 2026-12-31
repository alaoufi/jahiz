import { q } from '@/lib/db'
import { googleEnabled } from '@/lib/env'
import { deviceId, fail } from '@/lib/http'

/** يضيف بطاقة رمز العميل الثابت إلى محفظة Google */
export async function GET() {
  if (!googleEnabled()) return fail(404, 'محفظة Google غير مفعّلة.')
  const device = await deviceId()
  const [me] = device ? await q<{ code: string }>('select code from customers where device_id = ?1', [device]) : []
  if (!device || !me) return fail(403, 'افتح صفحة رمزك أولًا.')
  const { googleMeSaveUrl } = await import('@/lib/google-wallet')
  const url = await googleMeSaveUrl(device, me.code)
  await q('update customers set google_saved = 1 where device_id = ?1', [device])
  return Response.redirect(url, 302)
}
