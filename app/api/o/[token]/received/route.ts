import { after } from 'next/server'
import { customerView, ownOrder } from '@/lib/customer'
import { fail } from '@/lib/http'
import { syncCustomer } from '@/lib/notify'
import { act, getOrder } from '@/lib/store'

/** صاحب الطلب يؤكد الاستلام بنفسه، من الصفحة أو من زر الإشعار. يعمل فقط بعد أن يجعله المحل جاهزًا */
export async function POST(_: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const own = await ownOrder(token)
  if (!own) return fail(403, 'تأكيد الاستلام لصاحب الطلب فقط.')
  if (own.order.status !== 'picked_up') {
    if (own.order.status !== 'ready' || !(await act(own.order.shop_id, own.order.id, 'pickup'))) return fail(409, 'الطلب ليس جاهزًا للاستلام.')
    after(() => syncCustomer(own.order.id, false))
  }
  return Response.json(await customerView((await getOrder(token))!))
}
