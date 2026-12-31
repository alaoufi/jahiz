import { cookies } from 'next/headers'
import { adminCount, cleanUsername, saveAdmin } from '@/lib/admin'
import { ADMIN_COOKIE, ADMIN_SECONDS, checkPassword, dummyHash, makeAdminSession, pwStamp, safeEqual } from '@/lib/auth'
import { q } from '@/lib/db'
import { adminKey } from '@/lib/keys'
import { body, cookieOptions, fail, str } from '@/lib/http'

/** دخول عضو الإدارة. أول مرة فقط (لا أعضاء بعد): يُنشأ أول مشرف بمفتاح الإدارة ADMIN_KEY */
export async function POST(req: Request) {
  const data = await body(req)
  const username = cleanUsername(data.username)
  const password = typeof data.password === 'string' ? data.password.slice(0, 200) : ''
  if (!username) return fail(400, 'اسم المستخدم: حروف إنجليزية وأرقام، من 3 إلى 30.')
  if ((await adminCount()) === 0) {
    if ((process.env.ADMIN_KEY ?? '').length < 16) return fail(503, 'أضف السر ADMIN_KEY في إعدادات Cloudflare أولًا.')
    if (!safeEqual(str(data.key), adminKey())) return fail(401, 'مفتاح الإدارة غير صحيح.')
    if (password.length < 8) return fail(400, 'كلمة مرور المشرف 8 أحرف على الأقل.')
    await saveAdmin({ username, name: str(data.name, 60) || username, role: 'supervisor', password })
  }
  // نحجز المحاولة قبل فحص كلمة المرور، فلا تنفع المحاولات المتزامنة
  const [admin] = await q<{ id: string; password_hash: string }>(
    `update admins set
       locked_until = case when failed_logins >= 9 then ?2 + 300000 else 0 end,
       failed_logins = case when failed_logins >= 9 then 0 else failed_logins + 1 end
     where username = ?1 and locked_until < ?2 returning id, password_hash`, [username, Date.now()])
  if (!(await checkPassword(password, admin?.password_hash ?? await dummyHash())) || !admin) {
    return fail(401, 'اسم المستخدم أو كلمة المرور غير صحيحة. بعد 10 محاولات يتوقف الدخول 5 دقائق.')
  }
  await q('update admins set failed_logins = 0, locked_until = 0 where id = ?1', [admin.id])
  ;(await cookies()).set(ADMIN_COOKIE, makeAdminSession(admin.id, pwStamp(admin.password_hash)), cookieOptions(ADMIN_SECONDS))
  return Response.json({ ok: true })
}
