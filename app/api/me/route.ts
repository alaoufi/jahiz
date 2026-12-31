import { cookies } from 'next/headers'
import { DEVICE_COOKIE, deviceKey, newToken, readDeviceKey } from '@/lib/auth'
import { q } from '@/lib/db'
import { body, cookieOptions, deviceId, str } from '@/lib/http'
import { customerFor, liveOrders } from '@/lib/store'

/** رمز العميل الثابت وطلباته القائمة. أول فتح ينشئ هوية الجوال ورمزه.
 *  k: مفتاح موقّع من أيقونة الشاشة الرئيسية، يُستخدم فقط إن لم تكن للجهاز هوية */
export async function POST(req: Request) {
  let device = await deviceId()
  if (!device) {
    device = readDeviceKey(str((await body(req)).k, 200)) ?? newToken()
    ;(await cookies()).set(DEVICE_COOKIE, device, cookieOptions(60 * 60 * 24 * 400))
  }
  const me = await customerFor(device)
  const pushed = (await q('select 1 from customer_subs where device_id = ?1 limit 1', [device])).length > 0
  return Response.json({ code: me.code, key: deviceKey(device), pushed, wallet: !!me.google_saved, orders: await liveOrders(device) })
}
