import { generateRequestDetails } from 'web-push'
import { q } from './db'
import { appUrl } from './env'
import { vapidKeys } from './keys'

// نقبل خدمات المتصفحات المعروفة فقط، حتى لا يُستغل الخادم لإرسال طلبات لعناوين عشوائية
const HOSTS = [/^fcm\.googleapis\.com$/, /\.push\.services\.mozilla\.com$/, /\.push\.apple\.com$/, /\.notify\.windows\.com$/]

export function validEndpoint(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 1000) return false
  try {
    const u = new URL(value)
    return u.protocol === 'https:' && !u.port && HOSTS.some((h) => h.test(u.hostname))
  } catch { return false }
}

export async function pushWeb(cardId: string, payload: { title: string; body: string; url: string; tag: string; done?: string }) {
  // اشتراكات البطاقة نفسها، واشتراكات صاحبها من صفحة «رمزي» (تصلح لكل المحلات)
  const subs = await q<{ endpoint: string; p256dh: string; auth: string; mine: number }>(
    `select endpoint, p256dh, auth, 0 as mine from push_subs where card_id = ?1
     union select endpoint, p256dh, auth, 1 from customer_subs where device_id = (select device_id from cards where id = ?1) limit 8`, [cardId])
  await Promise.allSettled(subs.map(async (s) => {
    const r = await generateRequestDetails(
      { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(payload),
      { TTL: 3600, urgency: 'high', vapidDetails: { subject: appUrl(), ...vapidKeys() } })
    const headers = new Headers(r.headers as Record<string, string>)
    headers.delete('content-length')
    const res = await fetch(r.endpoint, {
      method: 'POST', headers, body: new Uint8Array(r.body as Buffer), signal: AbortSignal.timeout(8000),
    })
    if (res.status === 404 || res.status === 410) await q(`delete from ${s.mine ? 'customer_subs' : 'push_subs'} where endpoint = ?1`, [s.endpoint])
    else if (!res.ok) console.error('web push failed', res.status)
  }))
}

/** مفاتيح اشتراك المتصفح: مفتاح عام 65 بايت وسر 16 بايت */
export function validKeys(p256dh: string, auth: string) {
  const len = (v: string) => { try { return Buffer.from(v, 'base64url').length } catch { return 0 } }
  return /^[\w-]+=*$/.test(p256dh) && /^[\w-]+=*$/.test(auth) && len(p256dh) === 65 && len(auth) === 16
}
