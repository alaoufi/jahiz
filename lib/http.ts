import { cookies } from 'next/headers'
import { ADMIN_COOKIE, DEVICE_COOKIE, SESSION_COOKIE, pwStamp, readAdminSession, readSession } from './auth'
import { q } from './db'

export const fail = (status: number, error: string) => Response.json({ error }, { status })
/** جلسة المحل صالحة ما دامت كلمة مروره لم تتغير منذ الدخول */
export async function sessionShop() {
  const s = readSession((await cookies()).get(SESSION_COOKIE)?.value)
  if (!s) return null
  const [row] = await q<{ password_hash: string }>('select password_hash from shops where id = ?1', [s.id])
  return row && pwStamp(row.password_hash) === s.stamp ? s.id : null
}
export const deviceId = async () => (await cookies()).get(DEVICE_COOKIE)?.value
export const cookieOptions = (maxAge: number) => ({
  httpOnly: true, sameSite: 'lax' as const, path: '/', maxAge,
  secure: process.env.NODE_ENV === 'production',
})
export async function body(req: Request): Promise<Record<string, unknown>> {
  const data = await req.json().catch(() => null)
  return data && typeof data === 'object' ? data : {}
}
export const str = (v: unknown, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
export const isUuid = (v: string) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v)
export const adminSession = async () => readAdminSession((await cookies()).get(ADMIN_COOKIE)?.value)
