import { notFound } from 'next/navigation'
import { appleEnabled } from '@/lib/apple-wallet'
import { customerView, ticketView } from '@/lib/customer'
import { googleEnabled } from '@/lib/env'
import { vapidKeys } from '@/lib/keys'
import { providerPhone } from '@/lib/provider'
import { getOrder } from '@/lib/store'
import { ticketShop } from '@/lib/ticket'
import Pager from './pager'

export const dynamic = 'force-dynamic'
export default async function OrderPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const order = await getOrder(token)
  // رمز من شاشة العميل: الطلب يُنشأ من الصفحة نفسها، لا من معاينة الرابط
  const shop = order ? null : await ticketShop(token)
  const initial = order ? await customerView(order) : shop && ticketView(shop)
  if (!initial) notFound()
  return <Pager token={token} initial={initial}
    google={googleEnabled()} appleWallet={appleEnabled()} vapid={vapidKeys().publicKey} phone={await providerPhone()} />
}
