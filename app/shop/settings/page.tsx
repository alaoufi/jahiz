import { redirect } from 'next/navigation'
import { sessionShop } from '@/lib/http'
import { getShop, listCategories, orgBranches } from '@/lib/store'
import { seqOn } from '@/lib/numbering'
import { subsConfig } from '@/lib/subs'
import ShopSettings from './forms'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'إدارة المحل' }
export default async function SettingsPage() {
  const id = await sessionShop()
  const shop = id && (await getShop(id))
  if (!shop) redirect('/login')
  return <ShopSettings seq={await seqOn(shop.id)} subs={(await subsConfig()).on} categories={await listCategories()} branch={shop.org_id ? shop.branch_name : null}
    branches={shop.org_id ? [] : await orgBranches(shop.id)} shop={{
    place: { lat: shop.lat, lng: shop.lng, welcome: shop.welcome },
    loyalty: { on: !!shop.loyalty, goal: shop.stamp_goal, reward: shop.reward ?? 'طلب مجاني', days: shop.loyalty_days },
    profile: { id: shop.org, name: shop.name, category: shop.category_id, logo: shop.has_logo ? 1 : 0, ready: shop.own_ready, thanks: shop.thanks },
  }} />
}
