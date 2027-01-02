import { newToken } from './auth'
import { batch, q } from './db'

export type Status = 'preparing' | 'ready' | 'picked_up' | 'cancelled' | 'expired'
export type Shop = {
  id: string; slug: string; name: string; stamp_goal: number; late_minutes: number
  timezone: string; day_start_hour: number
  lat: number | null; lng: number | null; welcome: string | null
  loyalty: number; reward: string | null; loyalty_days: number | null
  category_id: string | null; has_logo: number; own_ready: string | null; thanks: string | null
  /** org: المنشأة (نفسه إن كان رئيسيًا). org_id: موجود للفروع فقط، وbranch_name اسم الفرع */
  org: string; org_id: string | null; branch_name: string; loyalty_off: number
  /** اشتراك هذا المحل أو الفرع نفسه (لا يُورث من المنشأة) */
  sub_until: number | null; sub_plan: 'paid' | 'free' | null
}
export type BoardOrder = {
  id: string; number: number; label: string; token: string; status: Status; remind_count: number
  waited: number; ready_for: number | null; picked_for: number | null
  linked: number; alerts: number; stamps: number | null; stars?: number | null
}
export type CustomerOrder = {
  id: string; number: number; label: string; token: string; status: Status; card_id: string | null; remind_count: number
  shop_id: string; shop_name: string; stamp_goal: number; loyalty: number; reward: string | null; loyalty_days: number | null; has_logo: number; ready_text: string | null; org_id: string; thanks: string | null
}
export type Card = {
  id: string; shop_id: string; token: string; stamps: number; google_saved: number; stamps_since: number | null
}

const DAY = 86_400_000
/** طلب قبيل بداية يوم العمل لا ينتهي فور تبدّل اليوم، بل بعد هذه المهلة */
const GRACE = 4 * 3_600_000
/** الأختام تنتهي إذا مرّت مدة المحل منذ أول ختم */
export const liveStamps = (c: { stamps: number; stamps_since: number | null }, days: number | null, now = Date.now()) =>
  days && c.stamps_since && c.stamps_since < now - days * DAY ? 0 : c.stamps

/** إعدادات الولاء: مثلًا 5 طلبات والسادس مجاني خلال 30 يومًا */
export function cleanLoyalty(v: Record<string, unknown>) {
  if (!v.on) return { on: false as const }
  const goal = Number(v.goal), days = v.days === '' || v.days == null ? null : Number(v.days)
  if (!Number.isInteger(goal) || goal < 1 || goal > 20) return null
  if (days !== null && (!Number.isInteger(days) || days < 1 || days > 365)) return null
  const reward = typeof v.reward === 'string' ? v.reward.trim().replace(/\s+/g, ' ').slice(0, 60) : ''
  return { on: true as const, goal, reward: reward || 'طلب مجاني', days }
}

export async function setLoyalty(shopId: string, l: NonNullable<ReturnType<typeof cleanLoyalty>>) {
  await q(l.on
    ? 'update shops set loyalty = 1, stamp_goal = ?2, reward = ?3, loyalty_days = ?4 where id = ?1'
    : 'update shops set loyalty = 0 where id = ?1',
  l.on ? [shopId, l.goal, l.reward, l.days] : [shopId])
}

/** يوم العمل: يبدأ في الساعة التي يحددها المحل، وليس عند منتصف الليل */
export function businessDay(shop: { timezone: string; day_start_hour: number }, at = Date.now()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: shop.timezone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit',
  }).formatToParts(at).map((x) => [x.type, Number(x.value)]))
  return new Date(Date.UTC(p.year, p.month - 1, p.day, p.hour - shop.day_start_hour)).toISOString().slice(0, 10)
}

export async function getRating(orderId: string) {
  return (await q<{ stars: number; note: string | null }>(
    'select stars, note from ratings where order_id = ?1', [orderId]))[0] ?? null
}

/** تقييم واحد لكل طلب، وبعد الاستلام فقط */
export async function rateOrder(orderId: string, stars: number, note: string | null, at = Date.now()) {
  return (await q(
    `insert into ratings (order_id, shop_id, stars, note, at)
     select id, shop_id, ?2, ?3, ?4 from orders where id = ?1 and status = 'picked_up'
     on conflict (order_id) do nothing returning order_id`, [orderId, stars, note, at])).length > 0
}

/** الفرع يأخذ هوية منشأته (الاسم والشعار والنشاط والعبارة والولاء)، وله موقعه وترقيمه ودخوله */
const BRAND = 'shops m on m.id = coalesce(s.org_id, s.id)'
/** قيمة من إعدادات منشأة المحل ?2 داخل أوامر التحديث */
const brand = (col: string) => `(select m.${col} from shops s join ${BRAND} where s.id = ?2)`

export async function getShop(id: string) {
  return (await q<Shop>(
    `select s.id, s.slug, m.name, s.name as branch_name, s.org_id, m.id as org, s.loyalty_off, s.sub_until, s.sub_plan, m.stamp_goal, s.late_minutes, s.timezone,
       s.day_start_hour, s.lat, s.lng, s.welcome, m.loyalty, m.reward, m.loyalty_days,
       m.category_id, m.logo is not null as has_logo, m.ready_text as own_ready, m.thanks
     from shops s join ${BRAND} where s.id = ?1`, [id]))[0] ?? null
}

/** موقع المحل ورسالة الترحيب: تظهر على شاشة قفل الآيفون إذا اقترب صاحب البطاقة من المحل */
export function cleanPlace(v: Record<string, unknown>) {
  if (v.lat == null && v.lng == null) return { lat: null, lng: null, welcome: null }
  const lat = Number(v.lat), lng = Number(v.lng)
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180 || (!lat && !lng)) return null
  const welcome = typeof v.welcome === 'string' ? v.welcome.trim().replace(/\s+/g, ' ').slice(0, 80) : ''
  return { lat: Math.round(lat * 1e6) / 1e6, lng: Math.round(lng * 1e6) / 1e6, welcome: welcome || null }
}

export async function setPlace(shopId: string, p: { lat: number | null; lng: number | null; welcome: string | null }, at = Date.now(), org = shopId) {
  await batch([
    [`update shops set lat = ?2, lng = ?3, welcome = ?4 where id = ?1`, [shopId, p.lat, p.lng, p.welcome]],
    // البطاقات المحفوظة تأخذ الموقع الجديد عند تحديثها التالي
    [`update cards set apple_updated = ?2 where shop_id = ?1`, [org, at]],
  ])
}

/** رقم الفاتورة اختياري: حروف وأرقام وشرطة، حتى 20 خانة. فارغ يعني الرقم الآلي. */
export function cleanInvoice(v: unknown) {
  const s = typeof v === 'string' ? v.trim().replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x660)) : ''
  if (!s) return null
  return /^[\p{L}\p{N}\-\/#]{1,20}$/u.test(s) ? s : undefined
}

/** رقم الفاتورة له طلب قائم الآن (قيد التحضير أو جاهز) في المحل نفسه. */
export class DuplicateInvoice extends Error {}
export async function invoiceLive(shopId: string, invoice: string) {
  const rows = await q(`select 1 from orders where shop_id = ?1 and invoice = ?2 and status in ('preparing', 'ready') limit 1`, [shopId, invoice])
  return rows.length > 0
}

/** رقم جديد: العدّاد والطلب في عملية واحدة، فلا يتكرر الرقم حتى لو ضغط كاشيران معًا.
 *  الرقم الآلي يُحفظ دائمًا، ورقم الفاتورة (إن وُجد) هو ما يظهر للمحل والعميل. */
export async function createOrder(shop: Shop, at = Date.now(), invoice: string | null = null, token = newToken()) {
  const day = businessDay(shop, at)
  const [, rows] = await batch([
    [`insert into counters (shop_id, business_day, last_number) values (?1, ?2, 1)
      on conflict (shop_id, business_day) do update set last_number = last_number + 1`, [shop.id, day]],
    [`insert into orders (id, shop_id, business_day, number, token, created_at, invoice)
      select ?3, shop_id, business_day, last_number, ?4, ?5, ?6 from counters
      where shop_id = ?1 and business_day = ?2
        and (?6 is null or not exists (select 1 from orders where shop_id = ?1 and invoice = ?6 and status in ('preparing', 'ready')))
      returning id, number, coalesce(invoice, number) as label, token, business_day`,
    [shop.id, day, crypto.randomUUID(), token, at, invoice]],
  ])
  const o = rows[0] as { id: string; number: number; label: string | number; token: string; business_day: string } | undefined
  if (!o) throw new DuplicateInvoice()
  return { ...o, label: String(o.label) }
}

/** الطلبات الحية فقط (قيد التحضير والجاهزة). ما انتهى يذهب للأرشيف */
export async function listBoard(shop: Shop) {
  const now = Date.now()
  const [, rows] = await batch([
    [`update orders set status = 'expired'
      where shop_id = ?1 and status in ('preparing', 'ready') and business_day < ?2 and created_at < ?3`,
    [shop.id, businessDay(shop, now), now - GRACE]],
    [`select o.id, o.number, cast(coalesce(o.invoice, o.number) as text) as label, o.token, o.status, o.remind_count,
        (?2 - o.created_at) / 1000 as waited, (?2 - o.ready_at) / 1000 as ready_for,
        (?2 - o.picked_at) / 1000 as picked_for,
        o.card_id is not null as linked,
        case when m.loyalty = 0 or s.loyalty_off = 1 then null
          when m.loyalty_days is not null and c.stamps_since < ?2 - m.loyalty_days * 86400000 then 0 else c.stamps end as stamps,
        (coalesce(c.google_saved, 0)
          or exists (select 1 from push_subs p join cards x on x.id = p.card_id where x.device_id = c.device_id)
          or exists (select 1 from customer_subs u where u.device_id = c.device_id)) as alerts
      from orders o join shops s on s.id = o.shop_id join ${BRAND} left join cards c on c.id = o.card_id
      where o.shop_id = ?1 and o.status in ('preparing', 'ready')
      order by o.business_day, o.number`, [shop.id, now]],
  ])
  return rows as BoardOrder[]
}

/** داخل تحديث cards: هل انتهت مدة الأختام؟ (?2 المحل، ?3 الوقت الآن) */
const EXPIRED = `coalesce(stamps_since < ?3 - ${brand('loyalty_days')} * 86400000, 0)`

export type Action = 'ready' | 'remind' | 'pickup' | 'cancel' | 'redeem'

/** يرجع false إذا كان الطلب في حالة لا تسمح بالإجراء (مثل ضغطة مكررة) */
export async function act(shopId: string, orderId: string, action: Action) {
  const own = 'id = ?1 and shop_id = ?2'
  const p = [orderId, shopId]
  const now = Date.now()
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
      // الختم فقط إذا فعّل المحل بطاقة الولاء، ويبدأ العدّ من جديد إذا انتهت المدة
      [`update cards set
          stamps = case when ${EXPIRED} then 1 else stamps + 1 end,
          stamps_since = case when ${EXPIRED} or stamps = 0 or stamps_since is null then ?3 else stamps_since end
        where id = (select card_id from orders where ${own} and status = 'ready')
          and ${brand('loyalty')} = 1 and (select loyalty_off from shops where id = ?2) = 0`, [...p, now]],
      [`update orders set status = 'picked_up', picked_at = ?3 where ${own} and status = 'ready' returning id`, [...p, now]],
    ]))[1].length > 0
    case 'redeem': return (await q(
      `update cards set stamps = stamps - ${brand('stamp_goal')},
         stamps_since = case when stamps = ${brand('stamp_goal')} then null else stamps_since end
       where id = (select card_id from orders where ${own} and status in ('preparing', 'ready'))
         and ${brand('loyalty')} = 1 and (select loyalty_off from shops where id = ?2) = 0 and not ${EXPIRED}
         and stamps >= ${brand('stamp_goal')} returning id`, [...p, now])).length > 0
  }
}

export async function linkCard(shopId: string, orderId: string, cardToken: string) {
  return (await q(
    `update orders set card_id = (select id from cards where token = ?3 and shop_id = ${brand('id')})
     where id = ?1 and shop_id = ?2 and status in ('preparing', 'ready')
       and exists (select 1 from cards where token = ?3 and shop_id = ${brand('id')}) returning id`,
    [orderId, shopId, cardToken])).length > 0
}

/** رمز العميل الثابت: واحد لكل جوال ويصلح في كل المحلات. يُنشأ عند أول فتح لصفحة «رمزي» */
export type Customer = { device_id: string; code: string; google_saved: number; phone: string | null }
export async function customerFor(deviceId: string, at = Date.now(), phone: string | null = null) {
  const [, rows] = await batch([
    [`insert into customers (device_id, code, created_at, phone) values (?1, ?2, ?3, ?4)
      on conflict (device_id) do update set phone = coalesce(?4, phone)`, [deviceId, newToken(), at, phone]],
    ['select device_id, code, google_saved, phone from customers where device_id = ?1', [deviceId]],
  ])
  return rows[0] as Customer
}
/** العميل المسجل لهذا الجوال، إن وُجد */
export async function getCustomer(deviceId: string) {
  return (await q<Customer>('select device_id, code, google_saved, phone from customers where device_id = ?1', [deviceId]))[0] ?? null
}
/** جوال نعرفه: مسح طلبًا في أي محل، أو سجّل برقمه */
export async function knownDevice(deviceId: string) {
  return (await q(`select 1 from cards where device_id = ?1 union select 1 from customers where device_id = ?1 limit 1`, [deviceId])).length > 0
}
/** جوال العميل: 05xxxxxxxx أو بصيغة دولية. يُحفظ بأرقامه فقط مع + إن وُجدت */
export function cleanMobile(v: unknown) {
  const s = (typeof v === 'string' ? v : '').replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/[\s\-()]/g, '')
  return /^(05\d{8}|\+?\d{10,15})$/.test(s) ? s : null
}

/** الكاشير يمسح رمز العميل الثابت: تُنشأ بطاقته في هذه المنشأة إن لم تكن، ويُربط الطلب بها */
export async function linkCustomer(shopId: string, orderId: string, code: string) {
  const [who] = await q<{ device_id: string; org: string }>(
    `select c.device_id, coalesce(s.org_id, s.id) as org from customers c, shops s where c.code = ?1 and s.id = ?2`, [code, shopId])
  if (!who) return false
  const [, rows] = await batch([
    ['insert into cards (id, shop_id, device_id, token) values (?1, ?2, ?3, ?4) on conflict (shop_id, device_id) do nothing',
      [crypto.randomUUID(), who.org, who.device_id, newToken()]],
    [`update orders set card_id = (select id from cards where shop_id = ?3 and device_id = ?4)
      where id = ?1 and shop_id = ?2 and status in ('preparing', 'ready') returning id`, [orderId, shopId, who.org, who.device_id]],
  ])
  return rows.length > 0
}

/** العميل يقول رقم جواله بدل المسح: يصلح في أي محل بعد أن سجّل رقمه مرة. آخر جوال سجّل الرقم هو المقصود */
export async function linkPhone(shopId: string, orderId: string, phone: string) {
  const n = /(5\d{8})$/.exec(phone)?.[1]
  const [who] = await q<{ code: string }>(
    `select code from customers where phone in (${n ? "'0' || ?1, '966' || ?1, '+966' || ?1" : '?1'}) order by created_at desc limit 1`, [n ?? phone])
  return who ? linkCustomer(shopId, orderId, who.code) : false
}

/** طلبات هذا الجوال القائمة في كل المحلات، الأحدث أولًا */
export const liveOrders = (deviceId: string) => q<{ token: string; label: string; status: string; shop: string }>(
  `select o.token, cast(coalesce(o.invoice, o.number) as text) as label, o.status, m.name as shop
   from orders o join cards c on c.id = o.card_id join shops s on s.id = o.shop_id join ${BRAND}
   where c.device_id = ?1 and o.status in ('preparing', 'ready') and o.created_at > ?2 order by o.created_at desc limit 5`,
  [deviceId, Date.now() - 24 * 3600_000])

async function customerOrder(where: string, value: string): Promise<CustomerOrder | null> {
  const [row] = await q(
    `select o.id, o.number, cast(coalesce(o.invoice, o.number) as text) as label, o.token, o.card_id, o.remind_count, o.shop_id, o.status, o.business_day, o.created_at,
       m.name as shop_name, m.stamp_goal, m.loyalty * (1 - s.loyalty_off) as loyalty, m.reward, m.loyalty_days, m.logo is not null as has_logo, m.id as org_id, m.thanks,
       s.timezone, s.day_start_hour,
       coalesce(m.ready_text, (select ready_text from categories where id = m.category_id)) as ready_text
     from orders o join shops s on s.id = o.shop_id join ${BRAND} where ${where}`, [value])
  if (!row) return null
  const { business_day, timezone, day_start_hour, created_at, ...order } = row
  const open = order.status === 'preparing' || order.status === 'ready'
  if (open && business_day < businessDay({ timezone, day_start_hour }) && created_at < Date.now() - GRACE) order.status = 'expired'
  return order as CustomerOrder
}
export const getOrder = (token: string) => customerOrder('o.token = ?1', token)
export const getOrderById = (id: string) => customerOrder('o.id = ?1', id)
export const latestOrder = (cardId: string) =>
  customerOrder('o.card_id = ?1 order by o.created_at desc limit 1', cardId)

/** آخر طلب لهذا الجوال في أي محل: يظهر على بطاقة رمزه الثابت في المحفظة */
export const latestForDevice = (deviceId: string) =>
  customerOrder('o.card_id in (select id from cards where device_id = ?1) order by o.created_at desc limit 1', deviceId)

const CARD = 'id, shop_id, token, stamps, google_saved, stamps_since'

/** أول جوال يمسح الرمز يأخذ الطلب. من يمسحه بعده يرى الحالة فقط. البطاقة للمنشأة، فتصلح في كل فروعها */
export async function claim(order: CustomerOrder, deviceId: string) {
  const [, , rows] = await batch([
    // لا تُنشأ بطاقة لطلب أخذه جوال آخر، حتى لا يترك طلبان متزامنان بطاقة يتيمة
    [`insert into cards (id, shop_id, device_id, token) select ?1, ?2, ?3, ?4
      where exists (select 1 from orders where id = ?5 and card_id is null)
      on conflict (shop_id, device_id) do nothing`, [crypto.randomUUID(), order.org_id, deviceId, newToken(), order.id]],
    [`update orders set card_id = (select id from cards where shop_id = ?2 and device_id = ?3)
      where id = ?1 and card_id is null and status in ('preparing', 'ready')`, [order.id, order.org_id, deviceId]],
    [`select ${CARD} from cards where shop_id = ?1 and device_id = ?2`, [order.org_id, deviceId]],
  ])
  return (rows[0] ?? null) as Card | null
}

export async function cardForDevice(shopId: string, deviceId: string) {
  return (await q<Card>(
    `select ${CARD} from cards where shop_id = ?1 and device_id = ?2`, [shopId, deviceId]))[0] ?? null
}

export async function getCard(id: string) {
  return (await q<Card & { shop_name: string; stamp_goal: number; lat: number | null; lng: number | null; welcome: string | null; has_logo: number; logo_v: number; ready_text: string | null }>(
    `select c.id, c.shop_id, c.token, c.stamps, c.google_saved, c.stamps_since, s.name as shop_name, s.stamp_goal, s.lat, s.lng, s.welcome,
       s.logo is not null as has_logo, length(s.logo) as logo_v,
       coalesce(s.ready_text, (select ready_text from categories where id = s.category_id)) as ready_text
     from cards c join shops s on s.id = c.shop_id where c.id = ?1`, [id]))[0] ?? null
}

/** تصنيف الأنشطة: تديره الإدارة، ويختار منه كل محل نشاطه */
export const listCategories = () => q<{ id: string; name: string; ready_text: string | null }>(
  'select id, name, ready_text from categories order by sort, name')
/** ready_text: عبارة الجاهزية لهذا النشاط، مثل «تفضل، جاء دورك». فارغة تعني «طلبك جاهز» */
export async function addCategory(name: string, readyText: string | null = null) {
  return (await q(`insert into categories (id, name, ready_text, sort)
    values (?1, ?2, ?3, (select coalesce(max(sort), 0) + 1 from categories))
    on conflict (name) do nothing returning id`, [crypto.randomUUID(), name, readyText])).length > 0
}
export async function setReadyText(id: string, readyText: string | null) {
  await q('update categories set ready_text = ?2 where id = ?1', [id, readyText])
}
export async function removeCategory(id: string) {
  await batch([[`update shops set category_id = null where category_id = ?1`, [id]], [`delete from categories where id = ?1`, [id]]])
}

/** الشعار صورة PNG مربعة صغيرة (data URL) يجهّزها المتصفح قبل الرفع */
export const LOGO_MAX = 120_000
export function cleanLogo(v: unknown) {
  if (v === null || v === '') return null
  return typeof v === 'string' && v.length <= LOGO_MAX && /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(v) ? v : undefined
}
export async function setProfile(shopId: string, p: { name: string; category: string | null; logo?: string | null; ready?: string | null; thanks?: string | null }, at = Date.now()) {
  await batch([
    [`update shops set name = ?2, category_id = (select id from categories where id = ?3), ready_text = ?4, thanks = ?5
      ${p.logo !== undefined ? ', logo = ?6' : ''} where id = ?1`,
    [shopId, p.name, p.category, p.ready ?? null, p.thanks ?? null, ...(p.logo !== undefined ? [p.logo] : [])]],
    [`update cards set apple_updated = ?2 where shop_id = ?1`, [shopId, at]],
  ])
}
export async function getLogo(shopId: string) {
  return (await q<{ logo: string | null }>(`select m.logo from shops s join ${BRAND} where s.id = ?1`, [shopId]))[0]?.logo ?? null
}

/** مواقع المنشأة وفروعها (حتى 10، حد بطاقة أبل) */
export const orgPlaces = (org: string) => q<{ lat: number; lng: number; welcome: string | null }>(
  'select lat, lng, welcome from shops where (id = ?1 or org_id = ?1) and lat is not null limit 10', [org])

/** فروع المنشأة ومن يشارك منها في الولاء */
export const orgBranches = (org: string) => q<{ id: string; name: string; main: number; loyalty_off: number }>(
  'select id, name, org_id is null as main, loyalty_off from shops where id = ?1 or org_id = ?1 order by org_id is not null, name', [org])
export async function setLoyaltyBranches(org: string, off: string[]) {
  await batch([
    ['update shops set loyalty_off = 0 where id = ?1 or org_id = ?1', [org]],
    ...off.map((id): [string, string[]] => ['update shops set loyalty_off = 1 where id = ?1 and (id = ?2 or org_id = ?2)', [id, org]]),
  ])
}

/** أرشيف الطلبات المنتهية (مُسلَّمة، ملغاة، منتهية) لآخر عدد من الأيام، الأحدث أولًا */
export type ArchiveRow = {
  id: string; label: string; status: Status; created_at: number; ready_at: number | null; picked_at: number | null
  stars: number | null; note: string | null
}
export const listArchive = (shopId: string, days: number, now = Date.now()) => q<ArchiveRow>(
  `select o.id, cast(coalesce(o.invoice, o.number) as text) as label, o.status, o.created_at, o.ready_at, o.picked_at,
     r.stars, r.note
   from orders o left join ratings r on r.order_id = o.id
   where o.shop_id = ?1 and o.status in ('picked_up', 'cancelled', 'expired') and o.created_at > ?2
   order by o.created_at desc limit 300`, [shopId, now - days * DAY])

/** إحصائيات المحل: اليوم وآخر 7 و30 يومًا، ومتوسطات التجهيز والانتظار، والتقييم، وعدد كل يوم */
export async function shopStats(shop: Shop, now = Date.now()) {
  const today = businessDay(shop, now)
  const [[t], daily] = await batch([
    [`select
        (select count(*) from orders where shop_id = ?1 and business_day = ?2) as today,
        (select count(*) from orders where shop_id = ?1 and created_at > ?3) as week,
        (select count(*) from orders where shop_id = ?1 and created_at > ?4) as month,
        (select count(*) from orders where shop_id = ?1 and created_at > ?4 and status = 'picked_up') as delivered,
        (select count(*) from orders where shop_id = ?1 and created_at > ?4 and status = 'cancelled') as cancelled,
        (select round(avg((ready_at - created_at) / 60000.0), 1) from orders where shop_id = ?1 and created_at > ?4 and ready_at is not null) as prep,
        (select round(avg((picked_at - ready_at) / 60000.0), 1) from orders where shop_id = ?1 and created_at > ?4 and picked_at is not null and ready_at is not null) as wait,
        (select round(avg(stars), 1) from ratings where shop_id = ?1 and at > ?4) as stars,
        (select count(*) from ratings where shop_id = ?1 and at > ?4) as ratings`,
    [shop.id, today, now - 7 * DAY, now - 30 * DAY]],
    [`select business_day as day, count(*) as n from orders where shop_id = ?1 and created_at > ?2
      group by business_day order by business_day`, [shop.id, now - 14 * DAY]],
  ])
  // آخر 14 يوم عمل متتالية، واليوم بلا طلبات يظهر صفرًا
  const counts = new Map((daily as { day: string; n: number }[]).map((d) => [d.day, d.n]))
  const days = Array.from({ length: 14 }, (_, i) => {
    const day = new Date(Date.parse(`${today}T00:00:00Z`) - (13 - i) * DAY).toISOString().slice(0, 10)
    return { day, n: counts.get(day) ?? 0 }
  })
  return { ...(t as { today: number; week: number; month: number; delivered: number; cancelled: number; prep: number | null; wait: number | null; stars: number | null; ratings: number }), days }
}

/** حذف طلب منتهٍ من الأرشيف نهائيًا (مع تقييمه). الطلبات الحية لا تُحذف من هنا */
export async function deleteArchived(shopId: string, orderId: string) {
  return (await q(`delete from orders where id = ?1 and shop_id = ?2 and status in ('picked_up', 'cancelled', 'expired') returning id`,
    [orderId, shopId])).length > 0
}

/** حذف كل الطلبات الملغاة في الفترة المعروضة دفعة واحدة. يرجع عدد المحذوف */
export async function deleteCancelled(shopId: string, days: number, now = Date.now()) {
  return (await q(`delete from orders where shop_id = ?1 and status = 'cancelled' and created_at > ?2 returning id`,
    [shopId, now - days * DAY])).length
}
