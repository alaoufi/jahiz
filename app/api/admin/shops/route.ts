import { can, currentAdmin, listShops } from '@/lib/admin'
import { hashPassword } from '@/lib/auth'
import { q } from '@/lib/db'
import { body, fail, str } from '@/lib/http'
import { startTrial, subsConfig } from '@/lib/subs'

const int = (v: unknown, min: number, max: number, fallback: number) => {
  const n = Number(v)
  return Number.isInteger(n) && n >= min && n <= max ? n : fallback
}

/** إضافة محل أو تعديل إطاره الأساسي (الاسم، النشاط، كلمة المرور، بداية اليوم، دقائق التأخير) */
export async function POST(req: Request) {
  if (!can(await currentAdmin(), 'shops')) return fail(403, 'ليست لديك صلاحية إدارة المحلات.')
  const data = await body(req)
  const name = str(data.name, 60)
  const password = typeof data.password === 'string' ? data.password : ''
  const category = str(data.category, 60) || null
  if (!name) return fail(400, 'اكتب اسم المحل.')
  if (password && (password.length < 4 || password.length > 200)) return fail(400, 'كلمة المرور 4 أحرف على الأقل.')
  const codeBy = data.codeBy === 'customer' ? 'customer' : 'shop'
  const dayStart = int(data.dayStart, 0, 23, 5), late = int(data.late, 1, 600, 15)
  if (data.id) {
    await q(`update shops set name = ?2, category_id = (select id from categories where id = ?3), day_start_hour = ?4,
      late_minutes = ?5, password_hash = coalesce(?6, password_hash), failed_logins = 0, locked_until = 0, code_by = ?7 where id = ?1`,
    [str(data.id, 60), name, category, dayStart, late, password ? await hashPassword(password) : null, codeBy])
  } else {
    const slug = str(data.slug, 60).toLowerCase()
    if (!/^[a-z0-9-]{2,60}$/.test(slug)) return fail(400, 'رمز المحل: حروف إنجليزية وأرقام وشرطات فقط.')
    if (!password) return fail(400, 'كلمة المرور 4 أحرف على الأقل.')
    // الفرع يتبع منشأة رئيسية (ليست فرعًا)، ويأخذ هويتها وولاءها
    const org = str(data.org, 60) || null
    if (org && !(await q('select 1 from shops where id = ?1 and org_id is null', [org])).length) return fail(400, 'اختر منشأة رئيسية للفرع.')
    const made = await q(`insert into shops (id, slug, name, password_hash, day_start_hour, late_minutes, category_id, org_id, code_by)
      values (?1, ?2, ?3, ?4, ?5, ?6, (select id from categories where id = ?7), ?8, ?9) on conflict (slug) do nothing returning id`,
    [crypto.randomUUID(), slug, name, await hashPassword(password), dayStart, late, org ? null : category, org, codeBy])
    if (!made.length) return fail(409, 'رمز المحل مستخدم.')
    const subs = await subsConfig()
    if (subs.on) await startTrial((made[0] as { id: string }).id, subs)
  }
  return Response.json({ shops: await listShops() })
}
