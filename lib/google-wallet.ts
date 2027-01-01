import { createSign } from 'node:crypto'
import { q } from './db'
import { appUrl } from './env'
import { readyText } from './message'
import { getCard, getRating, latestOrder } from './store'

const API = 'https://walletobjects.googleapis.com/walletobjects/v1'
const account = () => JSON.parse(process.env.GOOGLE_WALLET_SERVICE_ACCOUNT!) as { client_email: string; private_key: string }
const objectId = (cardId: string) => `${process.env.GOOGLE_WALLET_ISSUER_ID}.card-${cardId}`
const classId = (shopId: string) => `${process.env.GOOGLE_WALLET_ISSUER_ID}.shop-${shopId}`

const b64 = (v: unknown) => Buffer.from(JSON.stringify(v)).toString('base64url')
function signJwt(claims: object) {
  const a = account()
  const unsigned = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({ iss: a.client_email, iat: Math.floor(Date.now() / 1000), ...claims })}`
  return `${unsigned}.${createSign('RSA-SHA256').update(unsigned).sign(a.private_key, 'base64url')}`
}

let token: { value: string; until: number } | undefined
async function accessToken() {
  if (token && token.until > Date.now()) return token.value
  const aud = 'https://oauth2.googleapis.com/token'
  const res = await fetch(aud, {
    method: 'POST', signal: AbortSignal.timeout(8000),
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: signJwt({
        aud, scope: 'https://www.googleapis.com/auth/wallet_object.issuer', exp: Math.floor(Date.now() / 1000) + 3600,
      }),
    }),
  })
  if (!res.ok) throw new Error(`Google auth failed: ${res.status}`)
  const data = await res.json() as { access_token: string; expires_in: number }
  token = { value: data.access_token, until: Date.now() + (data.expires_in - 60) * 1000 }
  return token.value
}

async function call(method: 'POST' | 'PATCH' | 'PUT', path: string, data: unknown) {
  const res = await fetch(`${API}/${path}`, {
    method, body: JSON.stringify(data), signal: AbortSignal.timeout(8000),
    headers: { Authorization: `Bearer ${await accessToken()}`, 'Content-Type': 'application/json' },
  })
  if (!res.ok && res.status !== 404 && res.status !== 409) {
    // سبب قوقل مهم للتشخيص (مثل تجاوز 3 إشعارات في اليوم)، ولا يحمل رمز العميل
    const why = await res.json().catch(() => null) as { error?: { message?: string; errors?: { reason?: string }[] } } | null
    throw new Error(`Google Wallet ${res.status} ${why?.error?.errors?.[0]?.reason ?? ''}`.trim())
  }
  return { status: res.status, data: await res.json().catch(() => null) as any }
}

const text = (value: string) => ({ defaultValue: { language: 'ar', value } })

const COLORS: Record<string, string> = { ready: '#0B8F4D', picked_up: '#4A5A56', cancelled: '#4A5A56' }

/** الحالة هي الأهم، فتظهر كبيرة: «طلبك جاهز ✅» */
const HEADS: Record<string, string> = { preparing: 'قيد التحضير', picked_up: 'تم الاستلام', cancelled: 'أُلغي الطلب' }
export const head = (status: string, card: { ready_text?: string | null }) =>
  status === 'ready' ? `${readyText(card)} ✅` : HEADS[status]

/** شكل البطاقة مختصر: اسم المحل، والحالة كبيرة، ورقم الطلب تحتها. بعد الاستلام رابط للتقييم الاختياري */
export async function googleObject(cardId: string) {
  const card = (await getCard(cardId))!
  const order = await latestOrder(cardId)
  const current = order && order.status !== 'expired' ? order : null
  const rate = current?.status === 'picked_up' && !(await getRating(current.id))
  return {
    id: objectId(cardId), classId: classId(card.shop_id), state: 'ACTIVE',
    logo: card.has_logo
      ? { sourceUri: { uri: `${appUrl()}/api/logo/${card.shop_id}?v=${card.logo_v}` }, contentDescription: text(card.shop_name) }
      : { sourceUri: { uri: `${appUrl()}/icon-192.png` }, contentDescription: text('رِنّ RINN') },
    cardTitle: text(card.shop_name),
    subheader: text(current ? `طلب رقم ${current.label}` : 'رِنّ'),
    header: text(current ? head(current.status, card) : 'لا يوجد طلب حالي'),
    hexBackgroundColor: (current && COLORS[current.status]) ?? '#16302B',
    textModulesData: [],
    linksModuleData: { uris: rate ? [{ id: 'rate', uri: `${appUrl()}/o/${current!.token}`, description: 'قيّم طلبك (اختياري)' }] : [] },
    barcode: { type: 'QR_CODE', value: card.token, alternateText: 'اعرضه للكاشير' },
  }
}

/** فئة المحل بلا صفوف إضافية على وجه البطاقة (تُزيل صف الحالة والأختام من البطاقات القديمة) */
const shopClass = (id: string) => ({ id })
const classesReady = new Set<string>()
async function ensureClass(id: string) {
  if (classesReady.has(id)) return
  const made = await call('POST', 'genericClass', shopClass(id))
  if (made.status === 404) throw new Error('Google Wallet issuer not found')
  if (made.status === 409) await call('PUT', `genericClass/${id}`, shopClass(id))
  classesReady.add(id)
}

export async function googleSaveUrl(cardId: string) {
  const object = await googleObject(cardId)
  await ensureClass(object.classId)
  const inserted = await call('POST', 'genericObject', object)
  if (inserted.status === 409) await call('PATCH', `genericObject/${object.id}`, object)

  return `https://pay.google.com/gp/v/save/${signJwt({
    aud: 'google', typ: 'savetowallet', origins: [appUrl()],
    payload: { genericObjects: [{ id: object.id, classId: object.classId }] },
  })}`
}

/** يحدّث البطاقة، ويرسل تنبيهًا عند الجاهزية فقط (حد Google هو 3 تنبيهات لكل بطاقة في اليوم) */
export async function syncGoogle(cardId: string, notify?: { id: string; title: string; body: string }) {
  const object = await googleObject(cardId)
  await ensureClass(object.classId).catch(() => {}) // البطاقات القديمة تأخذ الشكل الجديد مع أول تحديث
  const res = await call('PATCH', `genericObject/${object.id}`, object)
  if (res.status === 404) return // العميل لم يطلب بطاقة Google أصلًا
  if (notify) {
    await call('POST', `genericObject/${object.id}/addMessage`, {
      message: { id: notify.id, header: notify.title, body: notify.body, messageType: 'TEXT_AND_NOTIFY' },
    })
  }
  await q('update cards set google_saved = ?2 where id = ?1', [cardId, res.data?.hasUsers === true ? 1 : 0])
}

/** بطاقة رمز العميل الثابت: بطاقة واحدة لكل المحلات بشكل لا يتغير، وتنبيه الجاهزية يصل عليها */
const meClass = () => `${process.env.GOOGLE_WALLET_ISSUER_ID}.rinn-me`
const meId = (code: string) => `${process.env.GOOGLE_WALLET_ISSUER_ID}.me-${code}`
async function meObject(deviceId: string, code: string) {
  const { latestForDevice } = await import('./store')
  const order = await latestForDevice(deviceId)
  const current = order && (order.status === 'preparing' || order.status === 'ready') ? order : null
  return {
    id: meId(code), classId: meClass(), state: 'ACTIVE',
    logo: { sourceUri: { uri: `${appUrl()}/icon-192.png` }, contentDescription: text('رِنّ RINN') },
    cardTitle: text('رِنّ RINN'),
    // وجه البطاقة ثابت كبطاقة الصراف: الاسم والرمز لا يتغيران، والطلب الحالي سطر تفصيلي تحته
    subheader: text('رمزك الثابت في كل المحلات'),
    header: text('بطاقة رِنّ'),
    hexBackgroundColor: '#16302B',
    textModulesData: current
      ? [{ id: 'order', header: `طلب ${current.label} من ${current.shop_name}`, body: head(current.status, current) }] : [],
    linksModuleData: { uris: [{ id: 'me', uri: `${appUrl()}/me`, description: 'صفحة رمزي' }] },
    barcode: { type: 'QR_CODE', value: code, alternateText: 'اعرضه للكاشير' },
  }
}
export async function googleMeSaveUrl(deviceId: string, code: string) {
  const object = await meObject(deviceId, code)
  await ensureClass(object.classId)
  const inserted = await call('POST', 'genericObject', object)
  if (inserted.status === 409) await call('PATCH', `genericObject/${object.id}`, object)
  return `https://pay.google.com/gp/v/save/${signJwt({
    aud: 'google', typ: 'savetowallet', origins: [appUrl()],
    payload: { genericObjects: [{ id: object.id, classId: object.classId }] },
  })}`
}
export async function syncGoogleMe(deviceId: string, code: string, notify?: { id: string; title: string; body: string }): Promise<string> {
  const object = await meObject(deviceId, code)
  const res = await call('PATCH', `genericObject/${object.id}`, object)
  if (res.status === 404) return 'missing'
  if (notify) {
    await call('POST', `genericObject/${object.id}/addMessage`, {
      message: { id: notify.id, header: notify.title, body: notify.body, messageType: 'TEXT_AND_NOTIFY' },
    })
  }
  const saved = res.data?.hasUsers === true
  await q('update customers set google_saved = ?2 where device_id = ?1', [deviceId, saved ? 1 : 0])
  return saved ? 'ok' : 'not-saved'
}
