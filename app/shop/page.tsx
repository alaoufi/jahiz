import { redirect } from 'next/navigation'
import { sessionShop } from '@/lib/http'
import { getShop, listBoard } from '@/lib/store'
import Board from './board'

export const dynamic = 'force-dynamic'
export const metadata = { manifest: '/shop.webmanifest' }
export default async function ShopPage() {
  const id = await sessionShop()
  const shop = id && (await getShop(id))
  if (!shop) redirect('/login')
  return <Board shop={{ name: shop.name, late: shop.late_minutes, goal: shop.stamp_goal,
    place: { lat: shop.lat, lng: shop.lng, welcome: shop.welcome } }} initial={await listBoard(shop)} />
}
