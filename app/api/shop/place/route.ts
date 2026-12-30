import { body, fail, sessionShop } from '@/lib/http'
import { cleanPlace, getShop, setPlace } from '@/lib/store'

/** حفظ موقع المحل ورسالة الترحيب، أو حذفهما بإرسال lat وlng فارغين */
export async function POST(req: Request) {
  const id = await sessionShop()
  const shop = id && (await getShop(id))
  if (!shop) return fail(401, 'سجّل الدخول من جديد.')
  const data = await body(req)
  const place = cleanPlace(data)
  if (!place) return fail(400, 'الموقع غير صحيح. استخدم زر «موقعي الحالي» أو الصق رابطًا من خرائط قوقل.')
  if (!('welcome' in data) && place.lat != null) place.welcome = shop.welcome // التحديد التلقائي يبقي رسالة الترحيب
  await setPlace(shop.id, place, Date.now(), shop.org)
  return Response.json({ place })
}
