import { createHmac, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { sessionSecret } from './keys'

const scryptAsync = promisify(scrypt) as (p: string, s: string, n: number, o: { N: number }) => Promise<Buffer>
export const SESSION_COOKIE = 'jahiz_shop'
export const DEVICE_COOKIE = 'jahiz_device'
export const SESSION_SECONDS = 60 * 60 * 24 * 30

export const newToken = () => randomBytes(16).toString('base64url')

export function safeEqual(a: string, b: string) {
  const x = createHmac('sha256', 'cmp').update(a).digest()
  const y = createHmac('sha256', 'cmp').update(b).digest()
  return timingSafeEqual(x, y)
}

/** توقيع مرتبط بغرض محدد، فلا يصلح توقيع بطاقة كجلسة دخول */
export const sign = (purpose: string, value: string) =>
  createHmac('sha256', sessionSecret()).update(`${purpose}:${value}`).digest('base64url')

/** ينقل بطاقة العميل من سفاري إلى أيقونة الشاشة الرئيسية، لأن آيفون يفصل ملفات الارتباط بينهما */
/** مفتاح موقّع لهوية الجوال: ينقل رمز العميل إلى أيقونة الشاشة الرئيسية (تخزينها منفصل عن المتصفح) */
export const deviceKey = (deviceId: string) => `${deviceId}.${sign('device', deviceId)}`
export function readDeviceKey(value: string) {
  const [id, mac] = value.split('.')
  return id && mac && safeEqual(mac, sign('device', id)) ? id : null
}
export const cardKey = (cardId: string) => `${cardId}.${sign('card', cardId)}`
export function readCardKey(value: string) {
  const [id, mac] = value.split('.')
  return id && mac && safeEqual(mac, sign('card', id)) ? id : null
}

// N=4096 حتى يبقى الدخول ضمن حد المعالجة في خطة Cloudflare المجانية، ومعه حد للمحاولات
const COST = 4096
export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString('hex')
  return `${COST}:${salt}:${(await scryptAsync(password, salt, 32, { N: COST })).toString('hex')}`
}

export async function checkPassword(password: string, stored: string) {
  const [cost, salt, hash] = stored.split(':')
  return timingSafeEqual(await scryptAsync(password, salt, 32, { N: Number(cost) }), Buffer.from(hash, 'hex'))
}

/** بصمة كلمة المرور داخل الجلسة: تغيير كلمة المرور ينهي كل الجلسات القديمة */
export const pwStamp = (passwordHash: string) => sign('pw', passwordHash).slice(0, 16)

export function makeSession(shopId: string, stamp: string, now = Date.now()) {
  const body = `${shopId}.${Math.floor(now / 1000) + SESSION_SECONDS}.${stamp}`
  return `${body}.${sign('session', body)}`
}

export function readSession(value: string | undefined, now = Date.now()) {
  const [id, exp, stamp, mac] = (value ?? '').split('.')
  if (!id || !exp || !stamp || !mac) return null
  if (!safeEqual(mac, sign('session', `${id}.${exp}.${stamp}`))) return null
  return Number(exp) * 1000 > now ? { id, stamp } : null
}

/** كلمة مرور وهمية تُفحص عند حساب غير موجود، حتى لا يكشف زمن الرد وجود الحساب */
let dummy: Promise<string> | undefined
export const dummyHash = () => (dummy ??= hashPassword('no-such-account'))

/** جلسة عضو الإدارة العامة: 12 ساعة، بتوقيع مستقل عن جلسة المحل */
export const ADMIN_COOKIE = 'rinn_admin'
export const ADMIN_SECONDS = 60 * 60 * 12
export function makeAdminSession(adminId: string, stamp: string, now = Date.now()) {
  const body = `${adminId}.${Math.floor(now / 1000) + ADMIN_SECONDS}.${stamp}`
  return `${body}.${sign('admin', body)}`
}
export function readAdminSession(value: string | undefined, now = Date.now()) {
  const [id, exp, stamp, mac] = (value ?? '').split('.')
  if (!id || !exp || !stamp || !mac || !safeEqual(mac, sign('admin', `${id}.${exp}.${stamp}`))) return null
  return Number(exp) * 1000 > now ? { id, stamp } : null
}
