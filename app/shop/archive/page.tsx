import { redirect } from 'next/navigation'
import { sessionShop } from '@/lib/http'
import { type ArchiveRow, getShop, listArchive } from '@/lib/store'
import { subsConfig } from '@/lib/subs'
import { ShopShell } from '../nav'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'أرشيف الطلبات' }
const RANGES = [{ d: 1, label: 'اليوم' }, { d: 7, label: '7 أيام' }, { d: 30, label: '30 يومًا' }]
const STATUS: Record<string, { label: string; cls: string }> = {
  picked_up: { label: 'تم التسليم', cls: 'on' }, cancelled: { label: 'ملغى', cls: 'stop' }, expired: { label: 'لم يُستلم', cls: 'bell' },
}
const mins = (a: number | null, b: number | null) => (a && b ? `${Math.max(0, Math.round((b - a) / 60000))} د` : '—')

export default async function ArchivePage({ searchParams }: { searchParams: Promise<{ d?: string }> }) {
  const id = await sessionShop()
  const shop = id && (await getShop(id))
  if (!shop) redirect('/login')
  const { d } = await searchParams
  const days = RANGES.find((r) => String(r.d) === d)?.d ?? 1
  const rows = await listArchive(shop.id, days)
  const when = new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn', { timeZone: shop.timezone, day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
  // مجموعات حسب اليوم، تنطوي وتتمدد
  const groups = new Map<string, ArchiveRow[]>()
  const dayOf = new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn', { timeZone: shop.timezone, weekday: 'long', day: 'numeric', month: 'long' })
  for (const r of rows) { const k = dayOf.format(r.created_at); groups.set(k, [...(groups.get(k) ?? []), r]) }
  return (
    <ShopShell subs={(await subsConfig()).on} current="archive" name={shop.name} logo={shop.has_logo ? `/api/logo/${shop.org}` : '/icon-192.png'} sub={shop.org_id ? shop.branch_name : 'أرشيف الطلبات'}>
      <header className="pane-head">
        <div><h1>أرشيف الطلبات</h1><p>الطلبات المنتهية: المُسلَّمة والملغاة والتي لم تُستلم.</p></div>
        <nav className="seg" aria-label="الفترة">
          {RANGES.map((r) => <a key={r.d} href={`/shop/archive?d=${r.d}`} aria-current={r.d === days ? 'page' : undefined}>{r.label}</a>)}
        </nav>
      </header>
      {!rows.length && <p className="empty">لا طلبات منتهية في هذه الفترة.</p>}
      <div className="groups">
        {[...groups].map(([day, list], i) => (
          <details key={day} className="fold" open={i === 0}>
            <summary><span className="tt">{day}<small>{list.length} طلب، {list.filter((r) => r.status === 'picked_up').length} مُسلَّم</small></span></summary>
            <ul className="rows arch">
              {list.map((r) => (
                <li key={r.id}>
                  <b className="no">{r.label}</b>
                  <span className="t"><span>{when.format(r.created_at)}</span>
                    <small>تجهيز {mins(r.created_at, r.ready_at)}، انتظار {mins(r.ready_at, r.picked_at)}{r.note ? `، «${r.note}»` : ''}</small></span>
                  {r.stars != null && <span className="stars-sm" aria-label={`${r.stars} من 5`}>{'★'.repeat(r.stars)}</span>}
                  <span className={`pill ${STATUS[r.status]?.cls ?? ''}`}>{STATUS[r.status]?.label ?? r.status}</span>
                </li>
              ))}
            </ul>
          </details>
        ))}
      </div>
    </ShopShell>
  )
}
