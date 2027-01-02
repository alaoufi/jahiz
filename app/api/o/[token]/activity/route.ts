import { after } from 'next/server'
import { saveActivity, validActivityToken } from '@/lib/activity'
import { ownOrder } from '@/lib/customer'
import { body, fail } from '@/lib/http'
import { syncCustomer } from '@/lib/notify'

/** تطبيق الآيفون يسلّم رمز البطاقة الحية لهذا الطلب. لصاحب الطلب فقط */
export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const own = await ownOrder((await params).token)
  if (!own) return fail(403, 'هذا الطلب ليس لهذا الجوال.')
  const data = await body(req)
  if (!validActivityToken(data.token)) return fail(400, 'رمز البطاقة غير صالح.')
  await saveActivity(own.order.id, { token: data.token, clip: data.clip === true, sandbox: data.sandbox === true })
  // ربما صار الطلب جاهزًا قبل وصول الرمز
  if (own.order.status !== 'preparing') after(() => syncCustomer(own.order.id, false))
  return Response.json({ ok: true })
}
