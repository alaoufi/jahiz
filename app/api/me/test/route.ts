import { after } from 'next/server'
import { saveDelivery } from '@/lib/delivery'
import { appUrl, googleEnabled } from '@/lib/env'
import { deviceId, fail } from '@/lib/http'
import { getCustomer } from '@/lib/store'
import { pushDevice } from '@/lib/webpush'

/** تنبيه تجريبي بعد 15 ثانية، ليقفل العميل جواله قبله. وتُحفظ نتيجته */
export async function POST() {
  const device = await deviceId()
  const me = device ? await getCustomer(device) : null
  if (!device || !me) return fail(403, 'افتح صفحة رمزك أولًا.')
  after(async () => {
    await new Promise((r) => setTimeout(r, 15000))
    const title = 'تنبيه تجريبي من رِنّ', body = 'وصلك هذا والجوال مقفل: التنبيهات تعمل.'
    const web = await pushDevice(device, { title, body, url: `${appUrl()}/me`, tag: 'test' })
    let wallet: string | null = null
    if (!web.length && googleEnabled() && me.google_saved) {
      try { wallet = await (await import('@/lib/google-wallet')).syncGoogleMe(device, me.code, { id: `test-${Date.now()}`, title, body }) }
      catch (e) { wallet = (e as Error).message }
    }
    await saveDelivery(device, { at: Date.now(), kind: 'test', web, wallet })
  })
  return Response.json({ ok: true })
}
