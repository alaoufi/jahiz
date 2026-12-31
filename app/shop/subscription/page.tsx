import { redirect } from 'next/navigation'
import { sessionShop } from '@/lib/http'
import { getShop } from '@/lib/store'
import { listPayments, priceText, subOf, subsConfig } from '@/lib/subs'
import { ShopShell } from '../nav'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'الاشتراك' }
const PLAN = { trial: 'تجربة مجانية', paid: 'اشتراك مدفوع', free: 'اشتراك مجاني' }
const STATE: Record<string, { label: string; cls: string }> = {
  free: { label: 'مجاني دائم', cls: 'on' }, trial: { label: 'فترة التجربة', cls: 'on' }, active: { label: 'ساري', cls: 'on' },
  due: { label: 'يقترب من الانتهاء', cls: 'bell' }, expired: { label: 'منتهٍ: الخدمة متوقفة', cls: 'stop' },
}

export default async function SubscriptionPage() {
  const id = await sessionShop()
  const shop = id && (await getShop(id))
  if (!shop) redirect('/login')
  const cfg = await subsConfig()
  if (!cfg.on) redirect('/shop') // ما دامت الاشتراكات غير مفعّلة لا يرى المحل هذه الصفحة
  const sub = subOf(shop, cfg)
  const payments = await listPayments(shop.id)
  const date = new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn', { timeZone: shop.timezone, day: 'numeric', month: 'long', year: 'numeric' })
  return (
    <ShopShell subs current="sub" name={shop.name} logo={shop.has_logo ? `/api/logo/${shop.org}` : '/icon-192.png'} sub={shop.org_id ? shop.branch_name : 'الاشتراك'}>
      <header className="pane-head"><div><h1>الاشتراك</h1><p>{shop.org_id ? `اشتراك ${shop.branch_name} وحده؛ لكل فرع اشتراكه.` : 'اشتراك هذا المحل.'}</p></div></header>
      <section className={`plan tint-${sub.state === 'expired' ? 'rose' : sub.state === 'due' ? 'amber' : 'mint'}`}>
        <span className={`pill ${STATE[sub.state].cls}`}>{STATE[sub.state].label}</span>
        <h2>{PLAN[sub.plan ?? 'trial']}</h2>
        {sub.until && <p>{sub.state === 'expired' ? 'انتهى في' : 'ينتهي في'} <b>{date.format(sub.until)}</b>{sub.state !== 'expired' && <>، بعد <b>{sub.daysLeft}</b> يوم</>}.</p>}
        {sub.plan === 'free' && <p>لا ينتهي، ولا يحتاج تجديدًا.</p>}
        {sub.state === 'expired' && <p>بياناتك وطلباتك محفوظة. المتوقف هو إضافة طلبات جديدة فقط، ويعود فور التجديد.</p>}
      </section>
      {sub.plan !== 'free' && (
        <section className="panel">
          <h2>التجديد</h2>
          <p>سعر الاشتراك <b>{priceText(cfg)}</b>{shop.org_id ? ' لهذا الفرع' : ''}.</p>
          {cfg.contact ? <p>للتجديد: <b>{cfg.contact}</b></p> : <p className="note">تواصل مع إدارة رِنّ للتجديد.</p>}
          <p className="note">بعد الدفع تفعّل الإدارة اشتراكك، ويُضاف الشهر على ما تبقى من مدتك.</p>
        </section>
      )}
      <section className="panel">
        <h2>سجل التجديدات</h2>
        {payments.length ? (
          <ul className="rows arch">
            {payments.map((p) => (
              <li key={p.at}><span className="t"><span>{p.months} شهر، {p.amount} ريال</span>
                <small>دُفع في {date.format(p.at)}، حتى {date.format(p.until)}</small></span></li>
            ))}
          </ul>
        ) : <p className="note">لا تجديدات مدفوعة بعد.</p>}
      </section>
    </ShopShell>
  )
}
