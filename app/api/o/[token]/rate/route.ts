import { after } from 'next/server'
import { customerView, ownOrder } from '@/lib/customer'
import { syncCustomer } from '@/lib/notify'
import { body, fail, str } from '@/lib/http'
import { rateOrder } from '@/lib/store'

/** تقييم اختياري من صاحب الطلب بعد استلامه: من 1 إلى 5 نجوم وملاحظة قصيرة */
export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const own = await ownOrder((await params).token)
  if (!own) return fail(403, 'التقييم لصاحب الطلب فقط.')
  if (own.order.status !== 'picked_up') return fail(409, 'التقييم يكون بعد استلام الطلب.')
  const data = await body(req)
  const stars = Number(data.stars)
  if (!Number.isInteger(stars) || stars < 1 || stars > 5) return fail(400, 'اختر من نجمة إلى خمس نجوم.')
  try {
    if (!(await rateOrder(own.order.id, stars, str(data.note, 200) || null))) return fail(409, 'تم تقييم هذا الطلب من قبل.')
  } catch (e) {
    if (/no such table/i.test(String(e))) return fail(503, 'التقييم غير متاح الآن.')
    throw e
  }
  after(() => syncCustomer(own.order.id, false)) // يزيل رابط التقييم من بطاقة المحفظة
  return Response.json(await customerView(own.order))
}
