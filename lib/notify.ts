import { q } from './db'
import { appUrl, googleEnabled } from './env'
import { statusText, thanksText } from './message'
import { getOrderById } from './store'
import { pushWeb } from './webpush'

/** يحدّث بطاقة العميل. مع alert يصله تنبيه أيضًا. فشل قناة لا يوقف الأخرى. */
export async function syncCustomer(orderId: string, alert: boolean) {
  const order = await getOrderById(orderId)
  if (!order?.card_id) return
  const [{ token }] = await q<{ token: string }>('select token from orders where id = ?1', [orderId])
  // بعد التسليم تصل العميل رسالة المحل (اكتمال الطلب)، وعند الجاهزية تنبيه الاستلام ومعه زر «تم الاستلام»
  const done = order.status === 'picked_up'
  const title = done ? thanksText(order) : statusText(order)
  const body = done ? `${order.shop_name}: تم استلام طلبك. يسعدنا تقييمك.` : `تفضل بالاستلام من ${order.shop_name}`
  const url = `${appUrl()}/o/${token}`
  const results = await Promise.allSettled([
    alert ? pushWeb(order.card_id, done ? { title, body, url, tag: orderId } : { title, body, url, tag: orderId, done: `${appUrl()}/api/o/${token}/received` }) : null,
    import('./apple-wallet').then(({ appleEnabled, syncApple }) => (appleEnabled() ? syncApple(order.card_id!) : null)),
    googleEnabled()
      ? import('./google-wallet').then(({ syncGoogle }) =>
        syncGoogle(order.card_id!, alert && !done ? { id: `${orderId}-${order.remind_count}`, title, body } : undefined))
      : null,
  ])
  for (const r of results) if (r.status === 'rejected') console.error('notify channel failed', r.reason?.message)
}
