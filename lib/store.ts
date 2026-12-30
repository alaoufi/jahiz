import { newToken } from './auth'
import { batch, q } from './db'

export type Status = 'preparing' | 'ready' | 'picked_up' | 'cancelled' | 'expired'
export type Shop = {
  id: string; slug: string; name: string; stamp_goal: number; late_minutes: number
  timezone: string; day_start_hour: number
  lat: number | null; lng: number | null; welcome: string | null
}
export type BoardOrder = {
  id: string; number: number; label: string; token: string; status: Status; remind_count: number
  waited: number; ready_for: number | null; picked_for: number | null
  linked: number; alerts: number; stamps: number | null; stars?: number | null
}
export type CustomerOrder = {
  id: string; number: number; label: string; token: string; status: Status; card_id: string | null; remind_count: number
  shop_id: string; shop_name: string; stamp_goal: number
}
export type Card = {
  id: string; shop_id: string; token: string; stamps: number; google_saved: number
}

/** يوم العمل: يبدأ في الساعة التي يحددها المحل، وليس عند منتصف الليل */
export function businessDay(shop: { timezone: string; day_start_hour: number }, at = Date.now()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: shop.timezone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit',
  }).formatToParts(at).map((x) => [x.type, Number(x.value)]))
  return new Date(Date.UTC(p.year, p.month - 1, p.day, p.hour - shop.day_start_hour)).toISOString().slice(0, 10)
}

/** جدول التقييم أُضيف لاحقًا: قبل تطبيق ملف الترحيل يُعامل كأنه فارغ */
async function optional<T>(rows: Promise<T[]>): Promise<T[]> {
  try { return await rows } catch (e) { if (/no such table/i.test(String(e))) return []; throw e }
}

export async function getRating(orderId: string) {
  return (await optional(q<{ stars: number; note: string | null }>(
    'select stars, note from ratings where order_id = ?1', [orderId])))[0] ?? null
}

/** تقييم واحد لكل طلب، وبعد الاستلام فقط */
export async function rateOrder(orderId: string, stars: number, note: string | null, at = Date.now()) {
  return (await q(
    `insert into ratings (order_id, shop_id, stars, note, at)
     select id, shop_id, ?2, ?3, ?4 from orders where id = ?1 and status = 'picked_up'
     on conflict (order_id) do nothing returning order_id`, [orderId, stars, note, at])).length > 0
}

/** خانات الموقع أُضيفت لاحقًا: إن لم يُطبَّق ملف الترحيل بعد تعمل الصفحات دونها بدل أن تتعطل */
async function placeQuery<T>(sql: string, params: (string | number | null)[]): Promise<T[]> {
  try {
    return await q<T>(sql, params)
  } catch (e) {
    if (!/no such column/i.test(String(e))) throw e
    return q<T>(sql.replace(/(\w+\.)?lat, (\w+\.)?lng, (\w+\.)?welcome/, 'null as lat, null as lng, null as welcome'), params)
  }
}

export async function getShop(id: string) {
  return (await placeQuery<Shop>(
    `select id, slug, name, stamp_goal, late_minutes, timezone, day_start_hour, lat, lng, welcome
     from shops where id = ?1`, [id]))[0] ?? null
}

/** موقع المحل ورسالة الترحيب: تظهر على شاشة قفل الآيفون إذا اقترب صاحب البطاقة من المحل */
export function cleanPlace(v: Record<string, unknown>) {
  if (v.lat == null && v.lng == null) return { lat: null, lng: null, welcome: null }
  const lat = Number(v.lat), lng = Number(v.lng)
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180 || (!lat && !lng)) return null
  const welcome = typeof v.welcome === 'string' ? v.welcome.trim().replace(/\s+/g, ' ').slice(0, 80) : ''
  return { lat: Math.round(lat * 1e6) / 1e6, lng: Math.round(lng * 1e6) / 1e6, welcome: welcome || null }
}

export async function setPlace(shopId: string, p: { lat: number | null; lng: number | null; welcome: string | null }, at = Date.now()) {
  await batch([
    [`update shops set lat = ?2, lng = ?3, welcome = ?4 where id = ?1`, [shopId, p.lat, p.lng, p.welcome]],
    // البطاقات المحفوظة تأخذ الموقع الجديد عند تحديثها التالي
    [`update cards set apple_updated = ?2 where shop_id = ?1`, [shopId, at]],
  ])
}

/** رقم الفاتورة اختياري: حروف وأرقام وشرطة، حتى 20 خانة. فارغ يعني الرقم الآلي. */
export function cleanInvoice(v: unknown) {
  const s = typeof v === 'string' ? v.trim().replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x660)) : ''
  if (!s) return null
  return /^[\p{L}\p{N}\-\/#]{1,20}$/u.test(s) ? s : undefined
}

/** رقم جديد: العدّاد والطلب في عملية واحدة، فلا يتكرر الرقم حتى لو ضغط كاشيران معًا.
 *  الرقم الآلي يُحفظ دائمًا، ورقم الفاتورة (إن وُجد) هو ما يظهر للمحل والعميل. */
export async function createOrder(shop: Shop, at = Date.now(), invoice: string | null = null) {
  const day = businessDay(shop, at)
  const [, rows] = await batch([
    [`insert into counters (shop_id, business_day, last_number) values (?1, ?2, 1)
      on conflict (shop_id, business_day) do update set last_number = last_number + 1`, [shop.id, day]],
    [`insert into orders (id, shop_id, business_day, number, token, created_at, invoice)
      select ?3, shop_id, business_day, last_number, ?4, ?5, ?6 from counters
      where shop_id = ?1 and business_day = ?2
      returning id, number, coalesce(invoice, number) as label, token, business_day`,
    [shop.id, day, crypto.randomUUID(), newToken(), at, invoice]],
  ])
  const o = rows[0] as { id: string; number: number; label: string | number; token: string; business_day: string }
  return { ...o, label: String(o.label) }
}

export async function listBoard(shop: Shop) {
  const now = Date.now()
  const [, rows] = await batch([
    [`update orders set status = 'expired'
      where shop_id = ?1 and status in ('preparing', 'ready') and business_day < ?2`,
    [shop.id, businessDay(shop, now)]],
    [`select o.id, o.number, cast(coalesce(o.invoice, o.number) as text) as label, o.token, o.status, o.remind_count,
        (?2 - o.created_at) / 1000 as waited, (?2 - o.ready_at) / 1000 as ready_for,
        (?2 - o.picked_at) / 1000 as picked_for,
        o.card_id is not null as linked, c.stamps,
        (coalesce(c.google_saved, 0)
          or exists (select 1 from push_subs p where p.card_id = o.card_id)) as alerts
      from orders o left join cards c on c.id = o.card_id
      where o.shop_id = ?1 and (o.status in ('preparing', 'ready')
        or (o.status = 'picked_up' and o.business_day = ?3))
      order by o.status = 'picked_up', o.business_day, o.number`, [shop.id, now, businessDay(shop, now)]],
  ])
  const orders = rows as BoardOrder[]
  const done = orders.filter((o) => o.status === 'picked_up').map((o) => o.id)
  if (done.length) {
    const stars = new Map((await optional(q<{ order_id: string; stars: number }>(
      `select order_id, stars from ratings where order_id in (${done.map((_, n) => `?${n + 1}`).join(',')})`, done)))
      .map((r) => [r.order_id, r.stars]))
    for (const o of orders) o.stars = stars.get(o.id) ?? null
  }
  return orders
}

export type Action = 'ready' | 'remind' | 'pickup' | 'cancel' | 'redeem'

/** يرجع false إذا كان الطلب في حالة لا تسمح بالإجراء (مثل ضغطة مكررة) */
export async function act(shopId: string, orderId: string, action: Action) {
  const own = 'id = ?1 and shop_id = ?2'
  const p = [orderId, shopId]
  switch (action) {
    case 'ready': return (await q(
      `update orders set status = 'ready', ready_at = ?3 where ${own} and status = 'preparing' returning id`,
      [...p, Date.now()])).length > 0
    case 'remind': return (await q(
      `update orders set remind_count = remind_count + 1 where ${own} and status = 'ready' returning id`, p)).length > 0
    case 'cancel': return (await q(
      `update orders set status = 'cancelled' where ${own} and status in ('preparing', 'ready') returning id`, p)).length > 0
    case 'pickup': return (await batch([
      // الختم أولًا ثم تغيير الحالة، في عملية واحدة: ختم واحد فقط لكل طلب
      [`update cards set stamps = stamps + 1
        where id = (select card_id from orders where ${own} and status = 'ready')`, p],
      [`update orders set status = 'picked_up', picked_at = ?3 where ${own} and status = 'ready' returning id`, [...p, Date.now()]],
    ]))[1].length > 0
    case 'redeem': return (await q(
      `update cards set stamps = stamps - (select stamp_goal from shops where id = ?2)
       where id = (select card_id from orders where ${own} and status in ('preparing', 'ready'))
         and stamps >= (select stamp_goal from shops where id = ?2) returning id`, p)).length > 0
  }
}

export async function linkCard(shopId: string, orderId: string, cardToken: string) {
  return (await q(
    `update orders set card_id = (select id from cards where token = ?3 and shop_id = ?2)
     where id = ?1 and shop_id = ?2 and status in ('preparing', 'ready')
       and exists (select 1 from cards where token = ?3 and shop_id = ?2) returning id`,
    [orderId, shopId, cardToken])).length > 0
}

async function customerOrder(where: string, value: string): Promise<CustomerOrder | null> {
  const [row] = await q(
    `select o.id, o.number, cast(coalesce(o.invoice, o.number) as text) as label, o.token, o.card_id, o.remind_count, o.shop_id, o.status, o.business_day,
       s.name as shop_name, s.stamp_goal, s.timezone, s.day_start_hour
     from orders o join shops s on s.id = o.shop_id where ${where}`, [value])
  if (!row) return null
  const { business_day, timezone, day_start_hour, ...order } = row
  const open = order.status === 'preparing' || order.status === 'ready'
  if (open && business_day < businessDay({ timezone, day_start_hour })) order.status = 'expired'
  return order as CustomerOrder
}
export const getOrder = (token: string) => customerOrder('o.token = ?1', token)
export const getOrderById = (id: string) => customerOrder('o.id = ?1', id)
export const latestOrder = (cardId: string) =>
  customerOrder('o.card_id = ?1 order by o.created_at desc limit 1', cardId)

const CARD = 'id, shop_id, token, stamps, google_saved'

/** أول جوال يمسح الرمز يأخذ الطلب. من يمسحه بعده يرى الحالة فقط. */
export async function claim(order: CustomerOrder, deviceId: string) {
  const [, , rows] = await batch([
    [`insert into cards (id, shop_id, device_id, token) values (?1, ?2, ?3, ?4)
      on conflict (shop_id, device_id) do nothing`, [crypto.randomUUID(), order.shop_id, deviceId, newToken()]],
    [`update orders set card_id = (select id from cards where shop_id = ?2 and device_id = ?3)
      where id = ?1 and card_id is null and status in ('preparing', 'ready')`, [order.id, order.shop_id, deviceId]],
    [`select ${CARD} from cards where shop_id = ?1 and device_id = ?2`, [order.shop_id, deviceId]],
  ])
  return rows[0] as Card
}

export async function cardForDevice(shopId: string, deviceId: string) {
  return (await q<Card>(
    `select ${CARD} from cards where shop_id = ?1 and device_id = ?2`, [shopId, deviceId]))[0] ?? null
}

export async function getCard(id: string) {
  return (await placeQuery<Card & { shop_name: string; stamp_goal: number; lat: number | null; lng: number | null; welcome: string | null }>(
    `select c.id, c.shop_id, c.token, c.stamps, c.google_saved, s.name as shop_name, s.stamp_goal, s.lat, s.lng, s.welcome
     from cards c join shops s on s.id = c.shop_id where c.id = ?1`, [id]))[0] ?? null
}
