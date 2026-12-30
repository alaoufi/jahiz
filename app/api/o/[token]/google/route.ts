import { ownOrder } from '@/lib/customer'
import { googleEnabled } from '@/lib/env'
import { q } from '@/lib/db'
import { fail } from '@/lib/http'

export async function GET(_: Request, { params }: { params: Promise<{ token: string }> }) {
  if (!googleEnabled()) return fail(404, 'محفظة Google غير مفعّلة.')
  const own = await ownOrder((await params).token)
  if (!own) return fail(403, 'هذا الطلب مربوط بجوال آخر.')
  const { googleSaveUrl } = await import('@/lib/google-wallet')
  const url = await googleSaveUrl(own.card.id)
  // تظهر للمحل «التنبيه مفعّل» من لحظة الإضافة، ولا تنتظر أول تغيير في حالة الطلب.
  // إن ألغى العميل الإضافة، يصحّحها أول تحديث للبطاقة (syncGoogle يقرأ hasUsers من Google).
  await q('update cards set google_saved = 1 where id = ?1', [own.card.id])
  return Response.redirect(url, 302)
}
