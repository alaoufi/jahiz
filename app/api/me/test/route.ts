import { after } from 'next/server'
import { appUrl } from '@/lib/env'
import { deviceId, fail } from '@/lib/http'
import { pushDevice } from '@/lib/webpush'

/** تنبيه تجريبي: واحد فوري يرجع نتيجته، وثانٍ بعد 15 ثانية ليجرّبه العميل والتطبيق مغلق */
export async function POST() {
  const device = await deviceId()
  if (!device) return fail(403, 'افتح صفحة رمزك أولًا.')
  const msg = (n: number) => ({ title: 'تنبيه تجريبي من رِنّ', body: n === 1 ? 'التنبيهات تعمل على جوالك.' : 'وصلك هذا والتطبيق مغلق: التنبيهات تعمل.', url: `${appUrl()}/me`, tag: `test-${n}` })
  const results = await pushDevice(device, msg(1))
  if (results.some((r) => r === 201 || r === 200)) {
    after(async () => { await new Promise((r) => setTimeout(r, 15000)); await pushDevice(device, msg(2)) })
  }
  return Response.json({ results })
}
