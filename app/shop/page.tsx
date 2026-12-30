import { redirect } from 'next/navigation'
import { sessionShop } from '@/lib/http'
import { getShop, listBoard, listCategories } from '@/lib/store'
import Board from './board'

export const dynamic = 'force-dynamic'
export const metadata = { manifest: '/shop.webmanifest' }
export default async function ShopPage() {
  const id = await sessionShop()
  const shop = id && (await getShop(id))
  if (!shop) redirect('/login')
  return <Board initial={await listBoard(shop)} categories={await listCategories()} shop={{
    late: shop.late_minutes,
    place: { lat: shop.lat, lng: shop.lng, welcome: shop.welcome },
    loyalty: { on: !!shop.loyalty, goal: shop.stamp_goal, reward: shop.reward ?? 'طلب مجاني', days: shop.loyalty_days },
    profile: { id: shop.id, name: shop.name, category: shop.category_id, logo: shop.has_logo ? 1 : 0, ready: shop.own_ready },
  }} />
}
