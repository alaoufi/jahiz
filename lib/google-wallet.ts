import { createSign } from 'node:crypto'
import { q } from './db'
import { appUrl } from './env'
import { shortStatus } from './message'
import { getCard, latestOrder } from './store'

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
  if (!res.ok && res.status !== 404 && res.status !== 409) throw new Error(`Google Wallet ${path}: ${res.status}`)
  return { status: res.status, data: await res.json().catch(() => null) as any }
}

const text = (value: string) => ({ defaultValue: { language: 'ar', value } })

const COLORS: Record<string, string> = { ready: '#0B8F4D', picked_up: '#4A5A56', cancelled: '#4A5A56' }

/** شكل البطاقة: الشعار، واسم المحل، ورقم الطلب كبيرًا، وتحته سطر بالحالة والأختام */
export async function googleObject(cardId: string) {
  const card = (await getCard(cardId))!
  const order = await latestOrder(cardId)
  const current = order && order.status !== 'expired' ? order : null
  return {
    id: objectId(cardId), classId: classId(card.shop_id), state: 'ACTIVE',
    logo: { sourceUri: { uri: `${appUrl()}/icon-192.png` }, contentDescription: text('رِنّ RINN') },
    cardTitle: text(card.shop_name),
    subheader: text(current ? 'رقم الطلب' : 'بطاقة الأختام'),
    header: text(current ? current.label : `${card.stamps} من ${card.stamp_goal}`),
    hexBackgroundColor: (current && COLORS[current.status]) ?? '#16302B',
    textModulesData: [
      { id: 'status', header: 'الحالة', body: current ? shortStatus(current) : 'لا يوجد طلب حالي' },
      { id: 'stamps', header: 'الأختام', body: `${card.stamps} من ${card.stamp_goal}` },
    ],
    barcode: { type: 'QR_CODE', value: card.token, alternateText: 'اعرضه عند الكاشير لإضافة الختم' },
  }
}

/** صف الحالة والأختام على وجه البطاقة نفسها، لا داخل التفاصيل فقط */
const field = (id: string) => ({ firstValue: { fields: [{ fieldPath: `object.textModulesData['${id}']` }] } })
const shopClass = (id: string) => ({
  id,
  classTemplateInfo: { cardTemplateOverride: { cardRowTemplateInfos: [
    { twoItems: { startItem: field('status'), endItem: field('stamps') } },
  ] } },
})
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
