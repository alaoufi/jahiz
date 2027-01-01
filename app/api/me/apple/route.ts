import { appleEnabled, buildMePass, passHeaders } from '@/lib/apple-wallet'
import { deviceId, fail } from '@/lib/http'
import { getCustomer } from '@/lib/store'

/** بطاقة العميل الثابتة لمحفظة أبل: الآيفون يعرض نافذة «إضافة» مباشرة */
export async function GET() {
  if (!appleEnabled()) return fail(404, 'محفظة أبل غير مفعّلة.')
  const device = await deviceId()
  const me = device ? await getCustomer(device) : null
  if (!device || !me?.phone) return fail(403, 'سجّل برقم جوالك في صفحة رمزك أولًا.')
  return new Response(await buildMePass(device, me.code), { headers: passHeaders })
}
