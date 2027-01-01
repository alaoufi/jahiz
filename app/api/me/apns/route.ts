import { saveApns, validToken } from '@/lib/apns'
import { body, deviceId, fail } from '@/lib/http'
import { knownDevice } from '@/lib/store'

/** تطبيق الآيفون يسلّم رمز إشعارات الجهاز ليُربط برمز العميل. يُجدَّد مع كل فتح */
export async function POST(req: Request) {
  const device = await deviceId()
  // يكفي أن يكون الجوال مسح طلبًا، بلا تسجيل برقم
  if (!device || !(await knownDevice(device))) return fail(403, 'امسح رمز طلبك أولًا.')
  const data = await body(req)
  if (!validToken(data.token)) return fail(400, 'رمز الجهاز غير صالح.')
  await saveApns(device, { token: data.token, clip: data.clip === true, full: data.full === true, sandbox: data.sandbox === true })
  return Response.json({ ok: true })
}
