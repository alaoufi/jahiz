import { q } from './db'

/** إشعارات أبل لتطبيق رِنّ وللـ App Clip. الأسرار في Cloudflare فقط:
 *  APPLE_TEAM_ID، وAPNS_KEY_ID، وAPNS_KEY (محتوى ملف .p8 كاملًا) */
/** معرّف التطبيق. نسخة التجربة لها معرّف مستقل يوضع في APPLE_BUNDLE، فلا يُحجز المعرّف الأصلي لحساب آخر */
export const APP_ID = process.env.APPLE_BUNDLE || 'me.alaoufi.rinn'
export const CLIP_ID = `${APP_ID}.Clip`
/** رنين عشر ثوانٍ داخل التطبيق والـ App Clip (ios/Sounds) */
export const RING = 'rinn.wav'
const env = () => ({ team: process.env.APPLE_TEAM_ID, keyId: process.env.APNS_KEY_ID, key: process.env.APNS_KEY })
export const apnsConfigured = () => { const e = env(); return !!(e.team && e.keyId && e.key) }

type Reg = { token: string; clip: boolean; full?: boolean; sandbox: boolean; at: number }
const key = (deviceId: string) => `apns:${deviceId}`
/** رمز الجهاز 64 خانة سداسية أو أطول. يُحفظ آخر رمز فقط لكل عميل */
export const validToken = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{64,200}$/.test(v)
export const saveApns = (deviceId: string, r: Omit<Reg, 'at'>) => q(
  'insert into settings (key, value) values (?1, ?2) on conflict (key) do update set value = ?2', [key(deviceId), JSON.stringify({ ...r, at: Date.now() })])
export async function getApns(deviceId: string) {
  const v = (await q<{ value: string }>('select value from settings where key = ?1', [key(deviceId)]))[0]?.value
  return v ? JSON.parse(v) as Reg : null
}
/** الـ App Clip بلا «السماح» إذنه مؤقت: 8 ساعات من آخر فتح. ومن ضغط «السماح» لا حد له */
export const apnsLive = (r: Reg | null, now = Date.now()) => !!r && (!r.clip || !!r.full || now - r.at < 8 * 3600_000)

const b64url = (b: ArrayBuffer | Uint8Array | string) =>
  Buffer.from(typeof b === 'string' ? Buffer.from(b) : new Uint8Array(b as ArrayBuffer)).toString('base64url')
let cached: { jwt: string; at: number } | null = null
/** توقيع ES256 بمفتاح أبل. أبل تقبل التوكن ساعة، فيُعاد استخدامه 40 دقيقة */
export async function apnsJwt(now = Date.now()) {
  if (cached && now - cached.at < 40 * 60_000) return cached.jwt
  const e = env()
  const der = Buffer.from(e.key!.replace(/-----[A-Z ]+-----/g, '').replace(/\s+/g, ''), 'base64')
  const k = await crypto.subtle.importKey('pkcs8', der, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign'])
  const head = b64url(JSON.stringify({ alg: 'ES256', kid: e.keyId })), body = b64url(JSON.stringify({ iss: e.team, iat: Math.floor(now / 1000) }))
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, k, Buffer.from(`${head}.${body}`))
  cached = { jwt: `${head}.${body}.${b64url(sig)}`, at: now }
  return cached.jwt
}

/** طلب واحد إلى أبل. gone: الرمز لم يعد صالحًا فلا فائدة من حفظه */
export async function sendApns(token: string, sandbox: boolean, headers: Record<string, string>, payload: unknown) {
  const res = await fetch(`https://${sandbox ? 'api.sandbox.push.apple.com' : 'api.push.apple.com'}/3/device/${token}`, {
    method: 'POST', signal: AbortSignal.timeout(8000),
    headers: { authorization: `bearer ${await apnsJwt()}`, 'apns-priority': '10', ...headers },
    body: JSON.stringify(payload),
  })
  const why = res.ok ? '' : await res.text().catch(() => '')
  if (!res.ok) console.error('apns failed', headers['apns-push-type'], res.status, why)
  return { status: res.status, gone: res.status === 410 || (res.status === 400 && why.includes('BadDeviceToken')) }
}

/** يرسل إشعارًا بصوت لجهاز العميل. يرجع رمز أبل (200 نجاح) أو نص الخطأ */
export async function pushApple(deviceId: string, n: { title: string; body: string; url: string; tag: string }): Promise<number | string | null> {
  if (!apnsConfigured()) return null
  const r = await getApns(deviceId)
  if (!r || !apnsLive(r)) return null
  try {
    const res = await sendApns(r.token, r.sandbox, {
      'apns-topic': r.clip ? CLIP_ID : APP_ID, 'apns-push-type': 'alert', 'apns-collapse-id': n.tag.slice(0, 64),
      // أبل تحتفظ بالإشعار يومًا إن كان الجوال مغلقًا أو بلا إنترنت
      'apns-expiration': String(Math.floor(Date.now() / 1000) + 24 * 3600),
    }, { aps: { alert: { title: n.title, body: n.body }, sound: RING }, url: n.url })
    if (res.gone) await q('delete from settings where key = ?1', [key(deviceId)])
    return res.status
  } catch (e) {
    console.error('apns error', (e as Error).message)
    return (e as Error).message || 'error'
  }
}
