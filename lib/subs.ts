import { batch, q } from './db'

import { DAY, PERIOD_DAYS, type SubsConfig, subOf } from './subs-shared'
export * from './subs-shared'
export async function subsConfig(): Promise<SubsConfig> {
  const m = Object.fromEntries((await q<{ key: string; value: string }>(
    `select key, value from settings where key like 'subs_%'`)).map((r) => [r.key, r.value]))
  return {
    on: m.subs_on === '1', price: Number(m.subs_price ?? 0), trialDays: Number(m.subs_trial_days ?? 14),
    contact: m.subs_contact ?? '', startedAt: Number(m.subs_started_at ?? 0),
  }
}

export function cleanSubsConfig(v: Record<string, unknown>) {
  const price = Number(v.price), trialDays = Number(v.trialDays)
  if (!Number.isFinite(price) || price < 0 || price > 100000) return null
  if (!Number.isInteger(trialDays) || trialDays < 0 || trialDays > 365) return null
  const contact = typeof v.contact === 'string' ? v.contact.trim().replace(/\s+/g, ' ').slice(0, 160) : ''
  return { on: !!v.on, price: Math.round(price * 100) / 100, trialDays, contact }
}

/** عند أول تفعيل تبدأ فترة التجربة لكل المحلات الموجودة من لحظة التفعيل */
export async function saveSubsConfig(c: NonNullable<ReturnType<typeof cleanSubsConfig>>, now = Date.now()) {
  const prev = await subsConfig()
  const started = c.on && !prev.on ? now : prev.startedAt
  const rows: [string, string][] = [['subs_on', c.on ? '1' : '0'], ['subs_price', String(c.price)],
    ['subs_trial_days', String(c.trialDays)], ['subs_contact', c.contact], ['subs_started_at', String(started)]]
  await batch(rows.map(([k, v]) => [`insert into settings (key, value) values (?1, ?2) on conflict (key) do update set value = ?2`, [k, v]]))
}

/** تجديد مدفوع: يمدّ من نهاية الاشتراك الحالي إن لم ينتهِ، وإلا من الآن، ويُسجَّل في السجل */
export async function renewSub(shopId: string, months: number, adminId: string | null, c: SubsConfig, now = Date.now()) {
  const [shop] = await q<{ sub_until: number | null; sub_plan: string | null }>('select sub_until, sub_plan from shops where id = ?1', [shopId])
  if (!shop) return null
  const cur = subOf({ ...shop, sub_plan: shop.sub_plan === 'free' ? null : shop.sub_plan }, { ...c, on: true }, now)
  const until = Math.max(now, cur.until ?? now) + months * PERIOD_DAYS * DAY
  await batch([
    [`update shops set sub_until = ?2, sub_plan = 'paid' where id = ?1`, [shopId, until]],
    [`insert into sub_payments (id, shop_id, months, amount, until, admin_id, at) values (?1, ?2, ?3, ?4, ?5, ?6, ?7)`,
      [crypto.randomUUID(), shopId, months, Math.round(months * c.price * 100) / 100, until, adminId, now]],
  ])
  return until
}
/** اشتراك مجاني دائم، أو إلغاء المجانية والعودة لما كان */
export const setFree = (shopId: string, free: boolean) => q(
  `update shops set sub_plan = case when ?2 = 1 then 'free' when sub_until is not null then 'paid' else null end where id = ?1`, [shopId, free ? 1 : 0])
/** إيقاف فوري: ينتهي الاشتراك الآن دون حذف أي بيانات */
export const stopSub = (shopId: string, now = Date.now()) => q(
  `update shops set sub_until = ?2, sub_plan = 'paid' where id = ?1`, [shopId, now])
/** محل جديد يبدأ تجربته من يوم إنشائه */
export const startTrial = (shopId: string, c: SubsConfig, now = Date.now()) => q(
  'update shops set sub_until = ?2 where id = ?1 and sub_until is null', [shopId, now + c.trialDays * DAY])

export const listPayments = (shopId: string) => q<{ months: number; amount: number; until: number; at: number }>(
  'select months, amount, until, at from sub_payments where shop_id = ?1 order by at desc limit 24', [shopId])

/** إحصائيات المنصة للإدارة العامة: الطلبات لكل يوم، والإيراد، وأعلى المحلات */
export async function platformStats(now = Date.now()) {
  const [[t], daily, top] = await batch([
    [`select (select count(*) from orders where created_at > ?1) as month,
        (select count(*) from orders where created_at > ?2) as week,
        (select count(*) from orders where created_at > ?1 and status = 'picked_up') as delivered,
        (select count(*) from orders where created_at > ?1 and status = 'cancelled') as cancelled,
        (select round(avg((ready_at - created_at) / 60000.0), 1) from orders where created_at > ?1 and ready_at is not null) as prep,
        (select round(avg(stars), 1) from ratings where at > ?1) as stars,
        (select count(*) from cards) as customers,
        (select coalesce(sum(amount), 0) from sub_payments where at > ?1) as revenue,
        (select coalesce(sum(amount), 0) from sub_payments) as revenue_all`, [now - 30 * DAY, now - 7 * DAY]],
    [`select date(created_at / 1000, 'unixepoch', '+3 hours') as day, count(*) as n from orders where created_at > ?1
      group by day order by day`, [now - 14 * DAY]],
    [`select coalesce(m.name || '، ' || s.name, s.name) as name, count(*) as n
      from orders o join shops s on s.id = o.shop_id left join shops m on m.id = s.org_id
      where o.created_at > ?1 group by s.id order by n desc limit 8`, [now - 30 * DAY]],
  ])
  const counts = new Map((daily as { day: string; n: number }[]).map((d) => [d.day, d.n]))
  const today = new Date(now + 3 * 3_600_000).toISOString().slice(0, 10)
  const days = Array.from({ length: 14 }, (_, i) => {
    const day = new Date(Date.parse(`${today}T00:00:00Z`) - (13 - i) * DAY).toISOString().slice(0, 10)
    return { day, n: counts.get(day) ?? 0 }
  })
  return {
    ...(t as { month: number; week: number; delivered: number; cancelled: number; prep: number | null; stars: number | null; customers: number; revenue: number; revenue_all: number }),
    days, top: top as { name: string; n: number }[],
  }
}
