import { cookies } from 'next/headers'
import { DEVICE_COOKIE, deviceKey, newToken, readDeviceKey } from '@/lib/auth'
import { apnsLive, getApns } from '@/lib/apns'
import { usesOf, vipUses } from '@/lib/customers'
import { q } from '@/lib/db'
import { getDelivery } from '@/lib/delivery'
import { body, cookieOptions, deviceId, fail, str } from '@/lib/http'
import { cleanMobile, customerFor, getCustomer, liveOrders } from '@/lib/store'

/** رمز العميل الثابت وطلباته القائمة. أول مرة يسجّل برقم جواله فيُنشأ رمزه.
 *  k: مفتاح موقّع من أيقونة الشاشة الرئيسية، يُستخدم فقط إن لم تكن للجهاز هوية */
export async function POST(req: Request) {
  const data = await body(req)
  let device = await deviceId()
  const fromKey = device ? null : readDeviceKey(str(data.k, 200))
  if (!device && fromKey) device = fromKey
  let me = device ? await getCustomer(device) : null
  if ('phone' in data) {
    const phone = cleanMobile(data.phone)
    if (!phone) return fail(400, 'اكتب رقم جوال صحيحًا، مثل 05xxxxxxxx.')
    device ??= newToken()
    me = await customerFor(device, Date.now(), phone)
  }
  // بلا تسجيل لا يُنشأ رمز ولا تُحفظ هوية للجوال
  if (!device || !me?.phone) return Response.json({ register: true })
  if (!(await deviceId())) (await cookies()).set(DEVICE_COOKIE, device, cookieOptions(60 * 60 * 24 * 400))
  // تنبيهات المتصفح، أو تنبيهات تطبيق الآيفون ما دام إذنه ساريًا
  const pushed = (await q('select 1 from customer_subs where device_id = ?1 limit 1', [device])).length > 0 || apnsLive(await getApns(device))
  const uses = await usesOf(device), vip = await vipUses()
  return Response.json({ uses, vip: vip > 0 && uses >= vip, code: me.code, key: deviceKey(device), pushed, wallet: !!me.google_saved, last: await getDelivery(device), orders: await liveOrders(device) })
}
