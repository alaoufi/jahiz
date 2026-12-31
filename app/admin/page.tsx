import { ROLE_NAMES, adminCount, adminStats, can, currentAdmin, listAdmins, listShops } from '@/lib/admin'
import { customerStats } from '@/lib/customers'
import { listCategories } from '@/lib/store'
import { providerPhone } from '@/lib/provider'
import { ringConfigured, ringLog, ringSettings } from '@/lib/ring'
import { platformStats, subsConfig } from '@/lib/subs'
import Dashboard, { AdminLogin, type Tab } from './dashboard'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'الإدارة العامة' }
export default async function AdminPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const me = await currentAdmin()
  if (!me) return <AdminLogin first={(await adminCount()) === 0} />
  const tab = (await searchParams).tab
  const rights = { categories: can(me, 'categories'), members: can(me, 'members'), subs: can(me, 'subs') }
  const allowed: Record<string, boolean> = { shops: true, stats: true, customers: true, categories: rights.categories, members: rights.members, subs: rights.subs }
  const show = (tab && allowed[tab] ? tab : 'home') as Tab
  return <Dashboard tab={show} me={{ ...me, roleName: ROLE_NAMES[me.role] }} rights={rights}
    stats={await adminStats()} shops={await listShops()} categories={await listCategories()}
    members={rights.members ? await listAdmins() : []} subs={await subsConfig()}
    platform={show === 'stats' ? await platformStats() : null} customers={show === 'customers' ? await customerStats(Date.now(), rights.subs) : null} phone={await providerPhone()}
    ring={rights.subs ? { ready: ringConfigured(), settings: await ringSettings(), log: await ringLog() } : null} />
}
