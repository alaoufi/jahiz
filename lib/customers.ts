import { batch, q } from './db'

const DAY = 86_400_000
/** الاستخدام: طلب رُبط بالعميل ولم يُلغَ */
const USES = `from cards c join orders o on o.card_id = c.id and o.status != 'cancelled'`

/** حد «العميل المميز»: عدد الاستخدامات الذي يجعل العميل مميزًا. 0 يعني غير مفعّل */
export async function vipUses() {
  return Number((await q<{ value: string }>(`select value from settings where key = 'vip_uses'`))[0]?.value ?? 0) || 0
}
export function cleanVip(v: unknown) {
  const n = Number(v === '' || v == null ? 0 : v)
  return Number.isInteger(n) && n >= 0 && n <= 10000 ? n : null
}
export const setVipUses = (n: number) => q(
  `insert into settings (key, value) values ('vip_uses', ?1) on conflict (key) do update set value = ?1`, [String(n)])

/** عدد استخدامات جوال واحد في كل المحلات */
export async function usesOf(deviceId: string) {
  return (await q<{ n: number }>(`select count(*) as n ${USES} where c.device_id = ?1`, [deviceId]))[0].n
}

export type CustomerRow = {
  no: number | null; phone: string | null; since: number | null; wallet: number; alerts: number
  uses: number; shops: number; last: number; vip: boolean; places: { name: string; n: number }[]
}
/** إحصائيات العملاء للإدارة العامة: كم عميل، ومن الأكثر استخدامًا، وأين ذهب كل واحد.
 *  لا تُعاد هوية الجوال ولا رمزه: العميل يُعرف برقم تسلسلي فقط */
export async function customerStats(now = Date.now(), withPhone = false) {
  const vip = await vipUses()
  const TOP = `select c.device_id ${USES} group by c.device_id order by count(*) desc, max(o.created_at) desc limit 50`
  const [[t], rows, places] = await batch([
    [`select (select count(*) from customers) as registered,
        (select count(*) from customers where google_saved = 1) as wallet,
        (select count(distinct device_id) from customer_subs) as alerts,
        (select count(*) from (select 1 ${USES} group by c.device_id)) as used,
        (select count(*) from (select 1 ${USES} group by c.device_id having count(*) >= 2)) as repeat,
        (select count(*) from (select 1 ${USES} where o.created_at > ?1 group by c.device_id)) as active,
        (select count(*) from (select 1 ${USES} group by c.device_id having count(*) >= ?2 and ?2 > 0)) as vips,
        (select count(*) ${USES}) as uses`, [now - 30 * DAY, vip]],
    [`select c.device_id, cu.rowid as no, case when ?1 then cu.phone end as phone, cu.created_at as since, coalesce(cu.google_saved, 0) as wallet,
        exists (select 1 from customer_subs x where x.device_id = c.device_id) as alerts,
        count(*) as uses, count(distinct coalesce(s.org_id, s.id)) as shops, max(o.created_at) as last
      ${USES} join shops s on s.id = o.shop_id left join customers cu on cu.device_id = c.device_id
      where c.device_id in (${TOP}) group by c.device_id order by uses desc, last desc`, [withPhone ? 1 : 0]],
    [`select c.device_id, m.name, count(*) as n
      ${USES} join shops s on s.id = o.shop_id join shops m on m.id = coalesce(s.org_id, s.id)
      where c.device_id in (${TOP}) group by c.device_id, m.id order by n desc`, []],
  ])
  const by = new Map<string, { name: string; n: number }[]>()
  for (const p of places as { device_id: string; name: string; n: number }[]) by.set(p.device_id, [...(by.get(p.device_id) ?? []), { name: p.name, n: p.n }])
  return {
    vip,
    totals: t as { registered: number; wallet: number; alerts: number; used: number; repeat: number; active: number; vips: number; uses: number },
    list: (rows as (Omit<CustomerRow, 'vip' | 'places'> & { device_id: string })[]).map(({ device_id, ...r }) => (
      { ...r, vip: vip > 0 && r.uses >= vip, places: by.get(device_id) ?? [] })),
  }
}
