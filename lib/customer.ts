import { cardKey } from './auth'
import { q } from './db'
import { deviceId } from './http'
import { type CustomerOrder, cardForDevice, getOrder, getRating } from './store'

/** يرجع بطاقة هذا الجوال فقط إذا كان هو صاحب الطلب */
export async function ownCard(order: CustomerOrder) {
  const device = await deviceId()
  const card = device ? await cardForDevice(order.shop_id, device) : null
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
    ? await q('select 1 from push_subs where card_id = ?1 limit 1', [card.id]) : []
  const rating = card && order.status === 'picked_up' ? await getRating(order.id) : null
  return {
    number: order.label, status: order.status, reminds: order.remind_count,
    shop: order.shop_name, goal: order.stamp_goal,
    mine: !!card, stamps: card?.stamps ?? null,
    pushed: push.length > 0, install: card ? cardKey(card.id) : null,
    rated: rating?.stars ?? null,
  }
}
export type CustomerView = Awaited<ReturnType<typeof customerView>>
