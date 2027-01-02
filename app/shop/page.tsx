import { redirect } from 'next/navigation'
import { sessionShop } from '@/lib/http'
import { getShop, listBoard } from '@/lib/store'
import { seqOn, suggestInvoice } from '@/lib/numbering'
import { renewText, subOf, subsConfig } from '@/lib/subs'
import Board from './board'

export const dynamic = 'force-dynamic'
export const metadata = { manifest: '/shop.webmanifest' }
export default async function ShopPage() {
  const id = await sessionShop()
  const shop = id && (await getShop(id))
  if (!shop) redirect('/login')
  const cfg = await subsConfig()
  const sub = subOf(shop, cfg)
  const notice = sub.state === 'expired' ? { stop: true, text: `انتهى اشتراك المحل. ${renewText(cfg)}.` }
    : sub.state === 'due' ? { stop: false, text: `ينتهي ${sub.plan === 'trial' ? 'اشتراكك التجريبي' : 'اشتراكك'} خلال ${sub.daysLeft} يوم. ${renewText(cfg)}.` } : null
  const auto = await seqOn(shop.id)
  const next = auto ? await suggestInvoice(shop.id) : ''
  return <Board initial={await listBoard(shop)} next={next} auto={auto} subs={cfg.on} notice={notice} shop={{
    late: shop.late_minutes, goal: shop.stamp_goal, branch: shop.org_id ? shop.branch_name : null, located: shop.lat != null,
    profile: { id: shop.org, name: shop.name, logo: shop.has_logo ? 1 : 0 },
  }} />
}
