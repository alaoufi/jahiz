import { q } from './db'
import { saveDelivery } from './delivery'
import { appUrl, googleEnabled } from './env'
import { activityText, statusText, thanksText } from './message'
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
  const [me] = await q<{ device_id: string; code: string }>(
    `select cu.device_id, cu.code from cards c join customers cu on cu.device_id = c.device_id where c.id = ?1 and cu.google_saved = 1`, [order.card_id])
  // رنّة الاتصال لمن سجّل جواله: عند الجاهزية والتذكير فقط
  const ringIt = async () => {
    if (!alert || done) return
    const { ring, ringConfigured, ringSettings } = await import('./ring')
    if (!ringConfigured()) return
    const s = await ringSettings()
    if (!s.on) return
    const [who] = await q<{ phone: string | null }>(
      'select cu.phone from cards c join customers cu on cu.device_id = c.device_id where c.id = ?1', [order.card_id])
    if (who?.phone) await ring(who.phone, s.seconds)
  }
  // تطبيق الآيفون أو الـ App Clip: إشعار بصوت والجوال مقفل
  const apple = async () => {
    let rang = false
    if (alert) {
      const [who] = await q<{ device_id: string }>('select device_id from cards where id = ?1', [order.card_id])
      if (who) {
        const { getApns, pushApple } = await import('./apns')
        const reg = await getApns(who.device_id)
        const sent = await pushApple(who.device_id, { title, body, url, tag: orderId })
        // الإذن المؤقت للـ App Clip قد يصل صامتًا والجوال مقفل، فلا نعتمد عليه في الرنين
        rang = sent === 200 && !!reg && (!reg.clip || !!reg.full)
      }
    }
    // البطاقة الحية على شاشة القفل تتغير مع كل حالة، وترنّ هي إن لم يصل الإشعار
    await (await import('./activity')).pushActivity(orderId, { status: order.status, text: activityText(order) }, alert && !rang ? { title, body } : undefined)
  }
  // بطاقة العميل الثابتة في محفظة أبل: تتحدث مع كل تغيير، وتغيّر سطر الطلب يُظهر الإشعار
  const appleMe = async () => {
    const { appleEnabled, syncAppleMe } = await import('./apple-wallet')
    if (!appleEnabled()) return
    const [who] = await q<{ device_id: string }>(
      'select cu.device_id from cards c join customers cu on cu.device_id = c.device_id where c.id = ?1', [order.card_id])
    if (who) await syncAppleMe(who.device_id)
  }
  const web = alert ? pushWeb(order.card_id, done ? { title, body, url, tag: orderId } : { title, body, url, tag: orderId, done: `${appUrl()}/api/o/${token}/received` }) : Promise.resolve(null)
  // التنبيه المباشر هو الأساس وبلا حد. المحفظة احتياط لمن لم يصله، لأن قوقل تحدّها بثلاثة في اليوم
  const reached = (await web.catch(() => null))?.some((r) => r === 200 || r === 201) ?? false
  const results = await Promise.allSettled([
    ringIt(), apple(), appleMe(),
    web,
    import('./apple-wallet').then(({ appleEnabled, syncApple }) => (appleEnabled() ? syncApple(order.card_id!) : null)),
    googleEnabled()
      ? import('./google-wallet').then(({ syncGoogle }) =>
        syncGoogle(order.card_id!, alert && !done && !reached ? { id: `${orderId}-${order.remind_count}`, title, body } : undefined))
      : null,
    // بطاقة رمز العميل الثابت (إن حفظها في محفظته) تعرض الطلب نفسه ويصلها التنبيه
    googleEnabled() && me
      ? import('./google-wallet').then(({ syncGoogleMe }) =>
        syncGoogleMe(me.device_id, me.code, alert && !done && !reached ? { id: `${orderId}-${order.remind_count}`, title, body } : undefined))
      : null,
  ])
  if (alert) {
    const [who] = await q<{ device_id: string }>('select device_id from cards where id = ?1', [order.card_id])
    const web = results[3], wallet = results[6]
    if (who) await saveDelivery(who.device_id, {
      at: Date.now(), kind: 'order',
      web: web.status === 'fulfilled' ? (web.value as (number | string)[] | null) ?? [] : [String(web.reason?.message)],
      // رسالة ما بعد الاستلام لا تُرسل للمحفظة (حدها 3 في اليوم)
      wallet: !me || done || reached ? null : wallet.status === 'fulfilled' ? wallet.value as string : String(wallet.reason?.message),
    })
  }
  for (const r of results) if (r.status === 'rejected') console.error('notify channel failed', r.reason?.message)
}
