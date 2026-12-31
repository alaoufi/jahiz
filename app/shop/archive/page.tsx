import { redirect } from 'next/navigation'
import { sessionShop } from '@/lib/http'
import { getShop, listArchive } from '@/lib/store'
import { subsConfig } from '@/lib/subs'
import { ShopShell } from '../nav'
import ArchiveList, { type Group } from './list'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'أرشيف الطلبات' }
const RANGES = [{ d: 1, label: 'اليوم' }, { d: 7, label: '7 أيام' }, { d: 30, label: '30 يومًا' }]
const mins = (a: number | null, b: number | null) => (a && b ? `${Math.max(0, Math.round((b - a) / 60000))} د` : null)

export default async function ArchivePage({ searchParams }: { searchParams: Promise<{ d?: string }> }) {
  const id = await sessionShop()
  const shop = id && (await getShop(id))
  if (!shop) redirect('/login')
  const { d } = await searchParams
  const days = RANGES.find((r) => String(r.d) === d)?.d ?? 1
  const rows = await listArchive(shop.id, days)
  const time = new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn', { timeZone: shop.timezone, hour: 'numeric', minute: '2-digit' })
  const dayOf = new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn', { timeZone: shop.timezone, weekday: 'long', day: 'numeric', month: 'long' })
  // مجموعات حسب اليوم، والأوقات مهيأة على الخادم بتوقيت المحل
  const list: Group[] = []
  for (const r of rows) {
    const day = dayOf.format(r.created_at)
    const g = list.at(-1)?.day === day ? list.at(-1)! : (list.push({ day, rows: [] }), list.at(-1)!)
    g.rows.push({ id: r.id, label: r.label, status: r.status, time: time.format(r.created_at), prep: mins(r.created_at, r.ready_at),
      wait: mins(r.ready_at, r.picked_at), stars: r.stars, note: r.note })
  }
  return (
    <ShopShell subs={(await subsConfig()).on} current="archive" name={shop.name} logo={shop.has_logo ? `/api/logo/${shop.org}` : '/icon-192.png'} sub={shop.org_id ? shop.branch_name : 'أرشيف الطلبات'}>
      <header className="pane-head">
        <div><h1>أرشيف الطلبات</h1><p>الطلبات المنتهية: المُسلَّمة والملغاة والتي لم تُستلم.</p></div>
        <nav className="seg" aria-label="الفترة">
          {RANGES.map((r) => <a key={r.d} href={`/shop/archive?d=${r.d}`} aria-current={r.d === days ? 'page' : undefined}>{r.label}</a>)}
        </nav>
      </header>
      <ArchiveList key={days} initial={list} days={days} period={RANGES.find((r) => r.d === days)!.label} />
    </ShopShell>
  )
}
