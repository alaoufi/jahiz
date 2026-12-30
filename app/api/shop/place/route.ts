import { body, fail, sessionShop } from '@/lib/http'
import { cleanPlace, getShop, setPlace } from '@/lib/store'

/** حفظ موقع المحل ورسالة الترحيب، أو حذفهما بإرسال lat وlng فارغين */
export async function POST(req: Request) {
  const id = await sessionShop()
  const shop = id && (await getShop(id))
  if (!shop) return fail(401, 'سجّل الدخول من جديد.')
  const place = cleanPlace(await body(req))
  if (!place) return fail(400, 'الموقع غير صحيح. استخدم زر «موقعي الحالي» أو الصق رابطًا من خرائط قوقل.')
  await setPlace(shop.id, place)
  return Response.json({ place })
}
