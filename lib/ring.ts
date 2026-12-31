import { q } from './db'

/** رنّة الاتصال: عند «جاهز» يرنّ جوال العميل رنّة قصيرة تنقطع قبل الرد (مكالمة فائتة)، عبر Twilio.
 *  الأسرار في إعدادات Cloudflare فقط: TWILIO_ACCOUNT_SID وTWILIO_AUTH_TOKEN وTWILIO_FROM */
const env = () => ({ sid: process.env.TWILIO_ACCOUNT_SID, token: process.env.TWILIO_AUTH_TOKEN, from: process.env.TWILIO_FROM })
export const ringConfigured = () => { const e = env(); return !!(e.sid && e.token && e.from) }

/** 05xxxxxxxx أو 9665xxxxxxxx أو +رقم دولي → الصيغة الدولية */
export function e164(phone: string | null | undefined) {
  const s = (phone ?? '').replace(/[\s\-()]/g, '')
  if (/^05\d{8}$/.test(s)) return `+966${s.slice(1)}`
  if (/^9665\d{8}$/.test(s)) return `+${s}`
  return /^\+\d{10,15}$/.test(s) ? s : null
}

export type RingSettings = { on: boolean; seconds: number }
const get = async (key: string) => (await q<{ value: string }>('select value from settings where key = ?1', [key]))[0]?.value
const set = (key: string, value: string) => q(
  'insert into settings (key, value) values (?1, ?2) on conflict (key) do update set value = ?2', [key, value])

export async function ringSettings(): Promise<RingSettings> {
  return { on: (await get('ring_on')) === '1', seconds: Number(await get('ring_seconds')) || 10 }
}
/** مدة الرنّة من 5 إلى 30 ثانية (5 أقل ما يقبله المزود) */
export function cleanRing(v: Record<string, unknown>): RingSettings | null {
  const seconds = Number(v.seconds ?? 10)
  return Number.isInteger(seconds) && seconds >= 5 && seconds <= 30 ? { on: v.on === true || v.on === 'on' || v.on === '1', seconds } : null
}
export async function saveRing(s: RingSettings) {
  await set('ring_on', s.on ? '1' : '0'); await set('ring_seconds', String(s.seconds))
}
/** آخر محاولة وعدد الرنّات: للمشرف ليعرف هل تعمل وكم استُخدمت */
export async function ringLog() {
  const last = await get('ring_last')
  return { total: Number(await get('ring_total')) || 0, last: last ? JSON.parse(last) as { at: number; ok: boolean; text: string } : null }
}

/** يتصل ثم ينقطع الاتصال وحده بعد المدة. لو ردّ العميل تُغلق المكالمة فورًا */
export async function ring(phone: string | null | undefined, seconds: number): Promise<{ ok: boolean; text: string }> {
  const e = env(), to = e164(phone)
  let out: { ok: boolean; text: string }
  if (!e.sid || !e.token || !e.from) out = { ok: false, text: 'أسرار Twilio غير مضافة في Cloudflare.' }
  else if (!to) out = { ok: false, text: 'رقم الجوال غير صالح.' }
  else {
    try {
      const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${e.sid}/Calls.json`, {
        method: 'POST', signal: AbortSignal.timeout(8000),
        headers: { Authorization: `Basic ${btoa(`${e.sid}:${e.token}`)}`, 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ To: to, From: e.from, Timeout: String(seconds), Twiml: '<Response><Hangup/></Response>' }),
      })
      const data = await res.json().catch(() => ({})) as { status?: string; code?: number; message?: string }
      out = res.ok ? { ok: true, text: `قُبل الاتصال (${data.status ?? res.status}).` }
        : { ok: false, text: `رفض المزود الاتصال: ${data.message ?? res.status}${data.code ? ` (رمز ${data.code})` : ''}` }
    } catch (err) { out = { ok: false, text: `تعذّر الوصول إلى المزود: ${(err as Error).message}` } }
  }
  await set('ring_last', JSON.stringify({ at: Date.now(), ...out }))
  if (out.ok) await q(`insert into settings (key, value) values ('ring_total', '1') on conflict (key) do update set value = cast(value as integer) + 1`)
  return out
}
