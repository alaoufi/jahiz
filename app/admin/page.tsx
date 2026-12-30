import { ROLE_NAMES, adminCount, adminStats, can, currentAdmin, listAdmins, listShops } from '@/lib/admin'
import { listCategories } from '@/lib/store'
import Dashboard, { AdminLogin } from './dashboard'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'الإدارة العامة' }
export default async function AdminPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const me = await currentAdmin()
  if (!me) return <AdminLogin first={(await adminCount()) === 0} />
  const tab = (await searchParams).tab
  const show = tab === 'categories' && can(me, 'categories') ? 'categories' : tab === 'members' && can(me, 'members') ? 'members'
    : tab === 'shops' ? 'shops' : 'home'
  return <Dashboard tab={show} me={{ ...me, roleName: ROLE_NAMES[me.role] }}
    rights={{ categories: can(me, 'categories'), members: can(me, 'members') }}
    stats={await adminStats()} shops={await listShops()} categories={await listCategories()} members={can(me, 'members') ? await listAdmins() : []} />
}
