import { cookies } from 'next/headers'
import { after } from 'next/server'
import { DEVICE_COOKIE, newToken } from '@/lib/auth'
import { customerView } from '@/lib/customer'
import { cookieOptions, deviceId, fail } from '@/lib/http'
import { syncCustomer } from '@/lib/notify'
import { claim, getOrder } from '@/lib/store'
import { useTicket } from '@/lib/ticket'

export async function POST(_: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  // رمز شاشة العميل يصير طلبًا عند أول فتح
  const order = (await getOrder(token)) ?? ((await useTicket(token)) ? await getOrder(token) : null)
  if (!order) return fail(404, 'الطلب غير موجود.')
  if (!order.card_id && (order.status === 'preparing' || order.status === 'ready')) {
    const device = (await deviceId()) ?? newToken()
    const card = await claim(order, device)
    // الكوكي فقط لمن أخذ الطلب فعلًا: طلبان متزامنان لا يبدّلان هوية الجوال
    if (card && (await getOrder(token))?.card_id === card.id) {
      ;(await cookies()).set(DEVICE_COOKIE, device, cookieOptions(60 * 60 * 24 * 400))
      // البطاقة المحفوظة من زيارة سابقة تعرض الرقم الجديد
      after(() => syncCustomer(order.id, false))
    }
  }
  return Response.json(await customerView((await getOrder(token))!))
}
