import { redirect } from 'next/navigation'
import { sessionShop } from '@/lib/http'
import { getShop, shopStats } from '@/lib/store'
import { Icon } from '../../ui'
import { subsConfig } from '@/lib/subs'
import { ShopShell } from '../nav'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'الإحصائيات' }

export default async function StatsPage() {
  const id = await sessionShop()
  const shop = id && (await getShop(id))
  if (!shop) redirect('/login')
  const st = await shopStats(shop)
  const max = Math.max(1, ...st.days.map((d) => d.n))
  const dayFull = new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' })
  const tiles = [
    { label: 'طلبات اليوم', value: st.today, icon: 'list', tint: 'mint' },
    { label: 'آخر 7 أيام', value: st.week, icon: 'chart', tint: 'sky' },
    { label: 'آخر 30 يومًا', value: st.month, icon: 'archive', tint: 'teal' },
    { label: 'متوسط التجهيز', value: st.prep ?? '—', unit: 'دقيقة', icon: 'clock', tint: 'amber' },
    { label: 'انتظار الاستلام', value: st.wait ?? '—', unit: 'دقيقة', icon: 'clock', tint: 'lilac' },
    { label: st.ratings ? `التقييم (${st.ratings})` : 'التقييم', value: st.stars ?? '—', unit: 'من 5', icon: 'star', tint: 'rose' },
  ]
  return (
    <ShopShell subs={(await subsConfig()).on} current="stats" name={shop.name} logo={shop.has_logo ? `/api/logo/${shop.org}` : '/icon-192.png'} sub={shop.org_id ? shop.branch_name : 'الإحصائيات'}>
      <header className="pane-head"><div><h1>الإحصائيات</h1><p>أرقام آخر 30 يومًا، وعدد الطلبات لكل يوم.</p></div></header>
      <div className="tiles">
        {tiles.map((t) => (
          <div key={t.label} className={`tile tint-${t.tint}`}>
            <span className="ico"><Icon name={t.icon} /></span>
            <span className="v">{t.value}{t.unit && t.value !== '—' && <small>{t.unit}</small>}</span>
            <span className="l">{t.label}</span>
          </div>
        ))}
      </div>
      <section className="panel">
        <h2>الطلبات في آخر 14 يومًا</h2>
        <p className="note">الرقم تحت كل عمود هو يوم الشهر، واليوم الحالي آخرها.</p>
        <ol className="bars" aria-label="عدد الطلبات لكل يوم">
          {st.days.map((d) => (
            <li key={d.day} title={`${dayFull.format(Date.parse(d.day))}: ${d.n} طلب`}>
              <span className="n">{d.n || ''}</span>
              <span className="bar" style={{ blockSize: `${Math.round((d.n / max) * 100)}%` }} />
              <span className="d">{Number(d.day.slice(8))}</span>
            </li>
          ))}
        </ol>
        <p className="note">مُسلَّم: {st.delivered}، ملغى: {st.cancelled} (آخر 30 يومًا).</p>
      </section>
    </ShopShell>
  )
}
