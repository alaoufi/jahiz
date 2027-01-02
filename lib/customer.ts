import { cardKey } from './auth'
import { readyText, thanksText } from './message'
import { q } from './db'
import { deviceId } from './http'
import { type CustomerOrder, type Shop, cardForDevice, getCustomer, getOrder, getRating, liveStamps } from './store'

/** يرجع بطاقة هذا الجوال فقط إذا كان هو صاحب الطلب */
export async function ownCard(order: CustomerOrder) {
  const device = await deviceId()
  const card = device ? await cardForDevice(order.org_id, device) : null
  return card && card.id === order.card_id ? card : null
}

export async function ownOrder(token: string) {
  const order = await getOrder(token)
  const card = order && (await ownCard(order))
  return order && card ? { order, card } : null
}

export async function customerView(order: CustomerOrder) {
  const card = await ownCard(order)
  const push = card
    ? await q(`select 1 from push_subs where card_id in (select x.id from cards x where x.device_id = (select device_id from cards where id = ?1))
      union select 1 from customer_subs where device_id = (select device_id from cards where id = ?1) limit 1`, [card.id]) : []
  const rating = card && order.status === 'picked_up' ? await getRating(order.id) : null
  return {
    number: order.label, status: order.status, reminds: order.remind_count,
    shop: order.shop_name, goal: order.stamp_goal, logo: order.has_logo ? `/api/logo/${order.org_id}` : null,
    mine: !!card, stamps: card && order.loyalty ? liveStamps(card, order.loyalty_days) : null,
    reward: order.reward ?? 'طلب مجاني', days: order.loyalty_days,
    readyText: readyText(order), thanks: thanksText(order),
    pushed: push.length > 0, known: card ? !!(await getCustomer((await deviceId())!))?.phone : false, install: card ? cardKey(card.id) : null,
    rated: rating?.stars ?? null,
  }
}
/** عرض مؤقت لحظة المسح، قبل أن يأخذ العميل رقمه */
export const ticketView = (s: Shop): CustomerView => ({
  number: '', status: 'preparing', reminds: 0, shop: s.name, goal: s.stamp_goal, logo: s.has_logo ? `/api/logo/${s.org}` : null,
  mine: false, stamps: null, reward: s.reward ?? 'طلب مجاني', days: s.loyalty_days, readyText: readyText({}), thanks: thanksText({ shop_name: s.name }),
  pushed: false, known: false, install: null, rated: null,
})
export type CustomerView = Awaited<ReturnType<typeof customerView>>
