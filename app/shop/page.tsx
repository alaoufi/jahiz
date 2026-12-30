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
  return <Board initial={await listBoard(shop)} shop={{
    late: shop.late_minutes, goal: shop.stamp_goal, branch: shop.org_id ? shop.branch_name : null, located: shop.lat != null,
    profile: { id: shop.org, name: shop.name, logo: shop.has_logo ? 1 : 0 },
  }} />
}
