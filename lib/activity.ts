import { APP_ID, CLIP_ID, apnsConfigured, sendApns } from './apns'
import { q } from './db'

/** البطاقة الحية على شاشة قفل الآيفون (Live Activity): رمز لكل طلب، يُحذف عند انتهائه.
 *  أبل تنهي البطاقة بعد 8 ساعات، والإشعار العادي يبقى يعمل بعدها */
type Reg = { token: string; clip: boolean; sandbox: boolean; at: number }
const key = (orderId: string) => `activity:${orderId}`
export const validActivityToken = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{64,512}$/.test(v)

export async function saveActivity(orderId: string, r: Omit<Reg, 'at'>, now = Date.now()) {
  await q('insert into settings (key, value) values (?1, ?2) on conflict (key) do update set value = ?2', [key(orderId), JSON.stringify({ ...r, at: now })])
  // بقايا طلبات لم تُغلق: البطاقة نفسها تختفي بعد 12 ساعة كحد أقصى
  await q("delete from settings where key >= 'activity:' and key < 'activity;' and json_extract(value, '$.at') < ?1", [now - 12 * 3600_000])
}
export async function getActivity(orderId: string) {
  const v = (await q<{ value: string }>('select value from settings where key = ?1', [key(orderId)]))[0]?.value
  return v ? JSON.parse(v) as Reg : null
}

/** يحدّث البطاقة. alert يُضيء الشاشة ويرنّ، ويُمرَّر فقط إن لم يصل الإشعار العادي حتى لا يتكرر الصوت */
export async function pushActivity(orderId: string, s: { status: string; text: string }, alert?: { title: string; body: string }, now = Date.now()) {
  if (!apnsConfigured()) return null
  const r = await getActivity(orderId)
  if (!r) return null
  const sec = Math.floor(now / 1000), end = s.status !== 'preparing' && s.status !== 'ready'
  const res = await sendApns(r.token, r.sandbox, {
    'apns-topic': `${r.clip ? CLIP_ID : APP_ID}.push-type.liveactivity`, 'apns-push-type': 'liveactivity',
    'apns-expiration': String(sec + 8 * 3600),
  }, {
    aps: {
      timestamp: sec, event: end ? 'end' : 'update', 'content-state': { status: s.status, text: s.text },
      ...(end ? { 'dismissal-date': sec + 300 } : {}),
      ...(alert && !end ? { alert: { ...alert, sound: 'default' } } : {}),
    },
  })
  if (res.gone || (end && res.status === 200)) await q('delete from settings where key = ?1', [key(orderId)])
  return res.status
}
