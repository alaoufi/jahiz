import { newToken } from './auth'
import { q } from './db'
import { nextInvoice, seqOn, suggestInvoice } from './numbering'
import { DuplicateInvoice, type Shop, createOrder, getShop, invoiceLive } from './store'
import { subOf, subsConfig } from './subs'

/** رمز شاشة العميل: رابط طلب لم يُنشأ بعد. يصير طلبًا حين يفتحه أول عميل، ثم يظهر للتالي رمز جديد */
const key = (token: string) => `ticket:${token}`
const FRESH = 10 * 60_000 // بعدها تعرض الشاشة رمزًا جديدًا
const VALID = 30 * 60_000 // مهلة لمن مسح قبل التبديل بقليل
type Ticket = { shop: string; at: number }
const parse = (v?: string) => (v ? JSON.parse(v) as Ticket : null)

async function read(token: string) {
  return parse((await q<{ value: string }>('select value from settings where key = ?1', [key(token)]))[0]?.value)
}
export async function newTicket(shopId: string, now = Date.now()) {
  const token = newToken()
  await q('insert into settings (key, value) values (?1, ?2)', [key(token), JSON.stringify({ shop: shopId, at: now })])
  await q("delete from settings where key >= 'ticket:' and key < 'ticket;' and json_extract(value, '$.at') < ?1", [now - VALID])
  return token
}
export async function ticketShop(token: string, now = Date.now()) {
  const t = await read(token)
  return t && now - t.at < VALID ? getShop(t.shop) : null
}

/** يحوّل الرمز إلى طلب بالرقم التالي. الحذف يرجع صفًا لواحد فقط، فلا ينشئ جوالان طلبين من رمز واحد */
export async function useTicket(token: string, now = Date.now()) {
  const shop = await ticketShop(token, now)
  if (!shop || subOf(shop, await subsConfig()).state === 'expired') return false
  if (!(await q('delete from settings where key = ?1 returning key', [key(token)])).length) return false
  let invoice = await suggestInvoice(shop.id)
  for (let i = 0; i < 50; i++, invoice = nextInvoice(invoice)) {
    if (invoice && await invoiceLive(shop.id, invoice)) continue
    try { await createOrder(shop, now, invoice || null, token); return true }
    catch (e) { if (!(e instanceof DuplicateInvoice)) throw e }
  }
  return false
}

/** ما تعرضه شاشة العميل الآن. shown: الرمز المعروض حاليًا */
export async function screenState(shop: Shop, shown: string | null, now = Date.now()) {
  // طلب أنشأه الكاشير قبل قليل ولم يُمسح: رمزه أولًا، وهذا يخدم الترقيم اليدوي أيضًا
  const [order] = await q<{ token: string; label: string }>(
    `select token, cast(coalesce(invoice, number) as text) as label from orders
     where shop_id = ?1 and status = 'preparing' and card_id is null and created_at > ?2 order by created_at desc limit 1`, [shop.id, now - 5 * 60_000])
  const [taken] = shown ? await q<{ label: string }>(
    `select cast(coalesce(invoice, number) as text) as label from orders where token = ?1 and shop_id = ?2 and card_id is not null`, [shown, shop.id]) : []
  const base = { taken: taken?.label ?? null, auto: await seqOn(shop.id) }
  if (subOf(shop, await subsConfig()).state === 'expired') return { ...base, token: null, label: null, stopped: true }
  if (order) return { ...base, token: order.token, label: order.label, stopped: false }
  if (!base.auto) return { ...base, token: null, label: null, stopped: false }
  const t = shown ? await read(shown) : null
  const keep = t && t.shop === shop.id && now - t.at < FRESH
  return { ...base, token: keep ? shown! : await newTicket(shop.id, now), label: null, stopped: false }
}
export type ScreenState = Awaited<ReturnType<typeof screenState>>
