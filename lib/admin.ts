import { hashPassword, pwStamp } from './auth'
import { q } from './db'
import { adminSession } from './http'

export type Role = 'supervisor' | 'operator'
export type Admin = { id: string; username: string; name: string; role: Role }

/** الصلاحيات: المشرف كل شيء، والمشغّل المحلات فقط */
const RIGHTS: Record<Role, readonly string[]> = {
  supervisor: ['shops', 'categories', 'members', 'subs'],
  operator: ['shops'],
}
export const can = (a: Admin | null, right: 'shops' | 'categories' | 'members' | 'subs') => !!a && RIGHTS[a.role].includes(right)
export const ROLE_NAMES: Record<Role, string> = { supervisor: 'مشرف', operator: 'مشغّل' }

export async function currentAdmin() {
  const s = await adminSession()
  if (!s) return null
  const [row] = await q<Admin & { password_hash: string }>('select id, username, name, role, password_hash from admins where id = ?1', [s.id])
  if (!row || pwStamp(row.password_hash) !== s.stamp) return null
  const { password_hash: _, ...admin } = row
  return admin
}

export const listAdmins = () => q<Admin>('select id, username, name, role from admins order by role desc, name')
export const adminCount = async () => (await q<{ n: number }>('select count(*) as n from admins'))[0].n

export const cleanUsername = (v: unknown) => {
  const s = typeof v === 'string' ? v.trim().toLowerCase() : ''
  return /^[a-z0-9._-]{3,30}$/.test(s) ? s : null
}

/** إضافة عضو أو تحديثه (كلمة المرور اختيارية عند التحديث) */
export async function saveAdmin(a: { id?: string; username: string; name: string; role: Role; password?: string }) {
  const hash = a.password ? await hashPassword(a.password) : null
  if (a.id) {
    return (await q(`update admins set name = ?2, role = ?3, password_hash = coalesce(?4, password_hash),
      failed_logins = 0, locked_until = 0
      where id = ?1 and (?3 = 'supervisor' or role = 'operator'
        or (select count(*) from admins where role = 'supervisor') > 1) returning id`, [a.id, a.name, a.role, hash])).length > 0
  }
  return (await q(`insert into admins (id, username, name, password_hash, role) values (?1, ?2, ?3, ?4, ?5)
    on conflict (username) do nothing returning id`, [crypto.randomUUID(), a.username, a.name, hash!, a.role])).length > 0
}

/** لا يُحذف آخر مشرف، حتى لا تُغلق الإدارة على الجميع */
export async function removeAdmin(id: string) {
  return (await q(`delete from admins where id = ?1 and (role = 'operator'
    or (select count(*) from admins where role = 'supervisor') > 1) returning id`, [id])).length > 0
}

export type ShopRow = {
  id: string; slug: string; name: string; category: string | null; loyalty: number; has_logo: number
  orders_today: number; last_order: number | null; org_id: string | null; org_name: string | null
  category_id: string | null; day_start_hour: number; late_minutes: number; code_by: 'shop' | 'customer'
  sub_until: number | null; sub_plan: 'paid' | 'free' | null; orders_month: number
}
export const listShops = () => q<ShopRow>(
  `select s.id, s.slug, s.name, c.name as category, m.loyalty, m.logo is not null as has_logo, s.org_id,
     case when s.org_id is not null then m.name end as org_name, m.category_id, s.day_start_hour, s.late_minutes, s.code_by, s.sub_until, s.sub_plan,
     (select count(*) from orders o where o.shop_id = s.id and o.created_at > ?2) as orders_month,
     (select count(*) from orders o where o.shop_id = s.id and o.created_at > ?1) as orders_today,
     (select max(created_at) from orders o where o.shop_id = s.id) as last_order
   from shops s join shops m on m.id = coalesce(s.org_id, s.id) left join categories c on c.id = m.category_id
   order by m.name, s.org_id is not null, s.name`, [Date.now() - 86_400_000, Date.now() - 30 * 86_400_000])

/** أرقام اللوحة الرئيسية */
export async function adminStats(now = Date.now()) {
  const [r] = await q<{ orgs: number; branches: number; today: number; ready_avg: number | null; members: number; categories: number }>(
    `select (select count(*) from shops where org_id is null) as orgs,
       (select count(*) from shops where org_id is not null) as branches,
       (select count(*) from orders where created_at > ?1) as today,
       (select round(avg((ready_at - created_at) / 60000.0)) from orders where created_at > ?1 and ready_at is not null) as ready_avg,
       (select count(*) from admins) as members,
       (select count(*) from categories) as categories`, [now - 86_400_000])
  return r
}
