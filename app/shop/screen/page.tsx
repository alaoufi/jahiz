import { redirect } from 'next/navigation'
import { sessionShop } from '@/lib/http'
import { getShop } from '@/lib/store'
import Screen from './screen'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'شاشة العميل' }
export default async function ScreenPage() {
  const id = await sessionShop()
  const shop = id && (await getShop(id))
  if (!shop) redirect('/login')
  return <Screen name={shop.name} branch={shop.org_id ? shop.branch_name : null} logo={shop.has_logo ? `/api/logo/${shop.org}` : null} />
}
