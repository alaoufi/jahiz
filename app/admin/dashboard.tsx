'use client'
import { useEffect, useRef, useState } from 'react'
import type { Admin, ShopRow } from '@/lib/admin'
import { api } from '../client'
import { ask } from '../dialog'
import { AuthShell, Icon } from '../ui'
import { type SubsConfig, priceText, subOf } from '@/lib/subs-shared'

type Customers = Awaited<ReturnType<typeof import('@/lib/customers').customerStats>>
type Platform = Awaited<ReturnType<typeof import('@/lib/subs').platformStats>>

type Category = { id: string; name: string; ready_text: string | null }
const form = (e: React.FormEvent<HTMLFormElement>) => Object.fromEntries(new FormData(e.currentTarget))

function useAction<T>(url: string, apply: (r: T) => void) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const run = async (data: object, then?: () => void) => {
    setBusy(true); setError('')
    try { apply(await api<T>(url, data)); then?.() } catch (e) { setError((e as Error).message) }
    setBusy(false)
  }
  return { error, busy, run }
}

/** نافذة إضافة أو تعديل: تُفتح فوق القائمة بدل أن تزيحها */
function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { ref.current?.showModal() }, [])
  return (
    <dialog ref={ref} onClose={onClose} aria-label={title}>
      <div className="modal"><h2>{title}</h2>{children}</div>
    </dialog>
  )
}

export function AdminLogin({ first }: { first: boolean }) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); setError(''); setBusy(true)
    try { await api('/api/admin/login', form(e)); location.reload() } catch (err) { setError((err as Error).message); setBusy(false) }
  }
  return (
    <AuthShell>
      <form onSubmit={submit}>
        <h1>الإدارة العامة</h1>
        <p className="lead">{first ? 'أنشئ حسابك مرة واحدة، وبعدها تدخل باسم المستخدم وكلمة المرور فقط.' : 'ادخل باسم المستخدم وكلمة المرور.'}</p>
        {first && <label className="field">مفتاح الإدارة<small>قيمة ADMIN_KEY التي وضعتها في Cloudflare</small>
          <input name="key" type="password" dir="ltr" autoComplete="off" required /></label>}
        <label className="field">اسم المستخدم{first && <small>تختاره الآن، بالإنجليزي مثل mohamad</small>}
          <input name="username" dir="ltr" autoCapitalize="none" autoComplete="username" required /></label>
        <label className="field">كلمة المرور{first && <small>تختارها الآن، 8 أحرف على الأقل</small>}
          <input name="password" type="password" dir="ltr" minLength={first ? 8 : undefined} autoComplete={first ? 'new-password' : 'current-password'} required /></label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn wide" disabled={busy}>{first ? 'إنشاء الحساب والدخول' : 'دخول'}</button>
        {!first && <p className="alt">لشاشة محلك <a href="/login">ادخل من هنا</a>، أو اقرأ <a href="/guide">دليل الاستخدام</a></p>}
      </form>
    </AuthShell>
  )
}

export type Tab = 'home' | 'shops' | 'stats' | 'customers' | 'subs' | 'categories' | 'members'
type Stats = { orgs: number; branches: number; today: number; ready_avg: number | null; members: number; categories: number }
type Rights = { categories: boolean; members: boolean; subs: boolean }

export default function Dashboard({ tab, me, rights, stats, shops, categories, members, subs, platform, customers, phone, ring }: {
  tab: Tab; me: Admin & { roleName: string }; rights: Rights
  stats: Stats; shops: ShopRow[]; categories: Category[]; members: Admin[]
  subs: SubsConfig; platform: Platform | null; customers: Customers | null; phone: string; ring: RingInfo | null
}) {
  const nav: { id: Tab; label: string; icon: string; show: boolean; lead: string }[] = [
    { id: 'home', label: 'الرئيسية', icon: 'home', show: true, lead: 'نظرة على المنشآت والطلبات.' },
    { id: 'shops', label: 'المحلات', icon: 'store', show: true, lead: 'المنشآت وفروعها وإطارها الأساسي.' },
    { id: 'stats', label: 'الإحصائيات', icon: 'chart', show: true, lead: 'أرقام المنصة في آخر 30 يومًا.' },
    { id: 'customers', label: 'العملاء', icon: 'users', show: true, lead: 'من يستخدم الخدمة، وكم مرة، وفي أي المحلات.' },
    { id: 'subs', label: 'الاشتراكات', icon: 'card', show: rights.subs, lead: 'السعر وفترة التجربة، واشتراك كل محل وفرع.' },
    { id: 'categories', label: 'الأنشطة', icon: 'tag', show: rights.categories, lead: 'يختار كل محل نشاطه منها، ولكل نشاط عبارة جاهزية.' },
    { id: 'members', label: 'الأعضاء', icon: 'users', show: rights.members, lead: 'المشرف له كل الصلاحيات، والمشغّل يدير المحلات فقط.' },
  ]
  const here = nav.find((n) => n.id === tab)!
  return (
    <div className="dash">
      <aside className="side">
        {tab !== 'home' && <a className="back" href="/admin" aria-label="رجوع إلى الرئيسية"><Icon name="back" /></a>}
        <div className="brand-row"><img src="/icon-192.png" alt="" /><b>رِنّ</b><small>الإدارة العامة</small></div>
        <nav aria-label="أقسام الإدارة">
          {nav.filter((n) => n.show).map((n) => (
            <a key={n.id} href={n.id === 'home' ? '/admin' : `/admin?tab=${n.id}`} aria-current={tab === n.id ? 'page' : undefined}>
              <Icon name={n.icon} />{n.label}
            </a>
          ))}
        </nav>
        <div className="me">
          <span><b>{me.name}</b><small>{me.roleName}</small></span>
          <a href="/guide#admin">الدليل</a>
          <button onClick={async () => { await api('/api/admin/logout', {}); location.reload() }}>خروج</button>
        </div>
      </aside>
      <main className="pane">
        {tab === 'home' && <><Head title={here.label} lead={here.lead} /><Home stats={stats} shops={shops} rights={rights} phone={phone} ring={ring} /></>}
        {tab === 'shops' && <Shops initial={shops} categories={categories} head={here} />}
        {tab === 'stats' && platform && <><Head title={here.label} lead={here.lead} /><PlatformStats p={platform} shops={shops} subs={subs} /></>}
        {tab === 'customers' && customers && <><Head title={here.label} lead={here.lead} /><CustomerStats c={customers} canEdit={rights.subs} /></>}
        {tab === 'subs' && <Subs initialShops={shops} initialConfig={subs} head={here} />}
        {tab === 'categories' && <Categories initial={categories} head={here} />}
        {tab === 'members' && <Members initial={members} me={me.id} head={here} />}
      </main>
    </div>
  )
}

function Head({ title, lead, children }: { title: string; lead: string; children?: React.ReactNode }) {
  return <header className="pane-head"><div><h1>{title}</h1><p>{lead}</p></div>{children}</header>
}

function Home({ stats, shops, rights, phone, ring }: { stats: Stats; shops: ShopRow[]; rights: Rights; phone: string; ring: RingInfo | null }) {
  const busy = [...shops].filter((s) => s.orders_today > 0).sort((a, b) => b.orders_today - a.orders_today).slice(0, 5)
  const tiles = [
    { label: 'المنشآت', value: stats.orgs, href: '/admin?tab=shops', icon: 'store', tint: 'sky' },
    { label: 'الفروع', value: stats.branches, href: '/admin?tab=shops', icon: 'pin', tint: 'teal' },
    { label: 'طلبات 24 ساعة', value: stats.today, icon: 'list', tint: 'mint' },
    { label: 'متوسط التجهيز', value: stats.ready_avg == null ? '—' : stats.ready_avg, unit: 'دقيقة', icon: 'clock', tint: 'amber' },
    ...(rights.members ? [{ label: 'الأعضاء', value: stats.members, href: '/admin?tab=members', icon: 'users', tint: 'lilac' }] : []),
    ...(rights.categories ? [{ label: 'الأنشطة', value: stats.categories, href: '/admin?tab=categories', icon: 'tag', tint: 'rose' }] : []),
  ]
  return (
    <>
      <div className="tiles">
        {tiles.map((t) => {
          const body = <><span className="ico"><Icon name={t.icon} /></span><span className="v">{t.value}{'unit' in t && t.value !== '—' && <small>{t.unit}</small>}</span><span className="l">{t.label}</span></>
          return t.href ? <a key={t.label} className={`tile tint-${t.tint}`} href={t.href}>{body}</a> : <div key={t.label} className={`tile tint-${t.tint}`}>{body}</div>
        })}
      </div>
      <section className="panel">
        <h2>الأكثر طلبات في آخر 24 ساعة</h2>
        {busy.length ? (
          <ol className="rank">
            {busy.map((s) => <li key={s.id}><span>{s.org_name ? `${s.org_name}، ${s.name}` : s.name}</span><b>{s.orders_today}</b></li>)}
          </ol>
        ) : <p className="empty">لا طلبات في آخر 24 ساعة. أضف منشأة من «المحلات» لتبدأ.</p>}
      </section>
      {rights.subs && <Provider initial={phone} />}
      {ring && <Ring initial={ring} />}
    </>
  )
}

type RingLog = { total: number; last: { at: number; ok: boolean; text: string } | null }
type RingInfo = { ready: boolean; settings: { on: boolean; seconds: number }; log: RingLog }
/** رنّة الاتصال: عند «جاهز» يرنّ جوال العميل رنّة قصيرة تنقطع قبل الرد */
function Ring({ initial }: { initial: RingInfo }) {
  const [s, setS] = useState(initial.settings)
  const [log, setLog] = useState(initial.log)
  const [saved, setSaved] = useState('')
  const [to, setTo] = useState('')
  const [tested, setTested] = useState<{ ok: boolean; text: string } | null>(null)
  const save = useAction<{ settings: RingInfo['settings'] }>('/api/admin/ring', (r) => setS(r.settings))
  const test = useAction<{ result: { ok: boolean; text: string }; log: RingLog }>('/api/admin/ring', (r) => { setTested(r.result); setLog(r.log) })
  return (
    <details className="fold tint-amber">
      <summary><span className="chip"><Icon name="clock" /></span><span className="tt">رنّة الاتصال
        <small>{!initial.ready ? 'غير مربوطة بمزود' : s.on ? `مفعّلة: ${s.seconds} ثانية` : 'متوقفة'}</small></span></summary>
      <div className="in">
        <p className="note">عند «جاهز» يرنّ جوال العميل المسجل رنّة قصيرة تنقطع وحدها قبل الرد. لا تحتاج من العميل أي إعداد، وتعمل على الآيفون والأندرويد.</p>
        {!initial.ready && <p className="error" role="alert">أضف في إعدادات Cloudflare الأسرار الثلاثة: TWILIO_ACCOUNT_SID وTWILIO_AUTH_TOKEN وTWILIO_FROM، ثم أعد فتح الصفحة.</p>}
        <form onSubmit={(e) => { e.preventDefault(); setSaved(''); void save.run({ on: s.on, seconds: s.seconds }, () => setSaved('تم الحفظ.')) }}>
          <label className="check"><input type="checkbox" checked={s.on} onChange={(e) => setS({ ...s, on: e.target.checked })} />تفعيل الرنّة عند الجاهزية والتذكير</label>
          <label className="field">مدة الرنّة بالثواني<small>من 5 إلى 30. الأقصر أقل احتمالًا أن يرد العميل</small>
            <input type="number" inputMode="numeric" min={5} max={30} value={s.seconds} onChange={(e) => setS({ ...s, seconds: Number(e.target.value) })} /></label>
          <div className="actions">
            <button className="btn go" disabled={save.busy}>حفظ</button>
            {saved && <p className="ok" role="status">{saved}</p>}
            {save.error && <p className="error" role="alert">{save.error}</p>}
          </div>
        </form>
        <form onSubmit={(e) => { e.preventDefault(); setTested(null); void test.run({ test: to }) }}>
          <label className="field">جرّب على جوال<small>يرنّ هذا الرقم الآن بالمدة المحفوظة</small>
            <input type="tel" inputMode="tel" dir="ltr" maxLength={16} placeholder="05xxxxxxxx" value={to} onChange={(e) => setTo(e.target.value)} required /></label>
          <div className="actions">
            <button className="btn" disabled={test.busy || !initial.ready}>جرّب الرنّة</button>
            {tested && <p className={tested.ok ? 'ok' : 'error'} role="status">{tested.text}</p>}
            {test.error && <p className="error" role="alert">{test.error}</p>}
          </div>
        </form>
        <p className="note">رنّات أُرسلت: {log.total}.{log.last && ` آخر محاولة: ${log.last.text}`}</p>
      </div>
    </details>
  )
}

/** بيانات مقدم الخدمة التي يراها العميل في شاشة الانتظار والتوديع */
function Provider({ initial }: { initial: string }) {
  const [phone, setPhone] = useState(initial)
  const [saved, setSaved] = useState('')
  const { error, busy, run } = useAction<{ phone: string }>('/api/admin/provider', (r) => setPhone(r.phone))
  return (
    <details className="fold tint-teal">
      <summary><span className="chip"><Icon name="users" /></span><span className="tt">مقدم الخدمة
        <small>{phone ? `رِنّ RINN، لطلب الخدمة تواصل ${phone}` : 'رِنّ RINN، بلا رقم تواصل'}</small></span></summary>
      <form className="in" onSubmit={(e) => { e.preventDefault(); setSaved(''); void run(form(e), () => setSaved('تم الحفظ.')) }}>
        <p className="note">يظهر للعميل أسفل صفحة طلبه، في الانتظار وبعد الاستلام: «مقدم الخدمة رِنّ RINN، لطلب الخدمة تواصل» ثم هذا الرقم.</p>
        <label className="field">رقم الجوال لطلب الخدمة<small>اتركه فارغًا لإخفائه</small>
          <input name="phone" type="tel" inputMode="tel" dir="ltr" maxLength={24} defaultValue={phone} placeholder="05xxxxxxxx" /></label>
        <div className="actions">
          <button className="btn go" disabled={busy}>حفظ الرقم</button>
          {saved && <p className="ok" role="status">{saved}</p>}
          {error && <p className="error" role="alert">{error}</p>}
        </div>
      </form>
    </details>
  )
}

const ago = (t: number | null) => {
  if (!t) return 'لا طلبات'
  const d = Math.floor((Date.now() - t) / 86_400_000)
  return d < 1 ? 'اليوم' : `منذ ${d} يوم`
}
type HeadInfo = { label: string; lead: string }

function Shops({ initial, categories, head }: { initial: ShopRow[]; categories: Category[]; head: HeadInfo }) {
  const [shops, setShops] = useState(initial)
  const [edit, setEdit] = useState<ShopRow | 'new' | null>(null)
  const [org, setOrg] = useState('')
  const { error, busy, run } = useAction<{ shops: ShopRow[] }>('/api/admin/shops', (r) => setShops(r.shops))
  const current = edit === 'new' ? null : edit
  const isBranch = current ? !!current.org_id : !!org
  const mains = shops.filter((s) => !s.org_id)
  return (
    <>
      <Head title={head.label} lead={`${mains.length} منشأة و${shops.length - mains.length} فرع. ${head.lead}`}>
        <button className="btn go" onClick={() => { setOrg(''); setEdit('new') }}><Icon name="plus" />منشأة أو فرع</button>
      </Head>
      <section>
        {shops.length ? (
          <div className="groups">
            {mains.map((m, i) => {
              const rows = [m, ...shops.filter((x) => x.org_id === m.id)]
              const total = rows.reduce((n, x) => n + x.orders_today, 0)
              return (
                <details key={m.id} className="fold group" open={i === 0 && mains.length < 4}>
                  <summary>
                    {m.has_logo ? <img src={`/api/logo/${m.id}`} alt="" /> : <span className="ph"><Icon name="store" /></span>}
                    <span className="t">{m.name}<small>{[m.category, rows.length > 1 ? `${rows.length - 1} فرع` : null, `${total} طلب في 24 ساعة`].filter(Boolean).join('، ')}</small></span>
                    <span className={`pill${m.loyalty ? ' on' : ''}`}>{m.loyalty ? 'ولاء' : 'بلا ولاء'}</span>
                  </summary>
                  <ul className="rows">
                    {rows.map((x) => (
                      <li key={x.id}>
                        <span className="t">{x.org_id ? x.name : 'الرئيسي'}<small><bdi dir="ltr">{x.slug}</bdi>، {x.orders_today} طلب، آخر طلب: {ago(x.last_order)}</small></span>
                        <button className="btn quiet sm" onClick={() => setEdit(x)}>تعديل</button>
                      </li>
                    ))}
                    <li><button className="btn quiet sm" onClick={() => { setOrg(m.id); setEdit('new') }}><Icon name="plus" />فرع لهذه المنشأة</button></li>
                  </ul>
                </details>
              )
            })}
          </div>
        ) : <p className="empty">لا توجد محلات بعد. أضف أول منشأة.</p>}
      </section>
      {edit && (
        <Modal title={current ? `تعديل «${current.name}»` : isBranch ? 'فرع جديد' : 'منشأة جديدة'} onClose={() => setEdit(null)}>
          <form className="fields" onSubmit={(e) => { e.preventDefault(); void run({ ...form(e), id: current?.id }, () => setEdit(null)) }}>
            {!current && <label className="field full">النوع<small>الفرع يأخذ شعار منشأته واسمها وولاءها، وله دخوله وترقيمه وموقعه</small>
              <select name="org" value={org} onChange={(e) => setOrg(e.target.value)}>
                <option value="">منشأة رئيسية</option>
                {mains.map((s) => <option key={s.id} value={s.id}>فرع لـ «{s.name}»</option>)}
              </select></label>}
            <label className={`field${isBranch ? ' full' : ''}`}>{isBranch ? 'اسم الفرع' : 'اسم المنشأة'}
              <input name="name" maxLength={60} defaultValue={current?.name} placeholder={isBranch ? 'مثل: فرع العليا' : undefined} required /></label>
            {!isBranch && <label className="field">النشاط
              <select name="category" defaultValue={current?.category_id ?? ''}>
                <option value="">بلا نشاط</option>
                {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select></label>}
            {!current && <label className="field">رمز الدخول<small>بالإنجليزي، مثل qahwa-1</small>
              <input name="slug" dir="ltr" autoCapitalize="none" pattern="[A-Za-z0-9\-]{2,60}" required /></label>}
            <label className={`field${current ? ' full' : ''}`}>كلمة المرور<small>{current ? 'اتركها فارغة لتبقى كما هي' : '4 أحرف على الأقل'}</small>
              <input name="password" type="password" dir="ltr" minLength={4} autoComplete="new-password" required={!current} /></label>
            <label className="field">بداية يوم العمل<small>الساعة التي يعود عندها الترقيم إلى 1</small>
              <input name="dayStart" type="number" min={0} max={23} defaultValue={current?.day_start_hour ?? 5} required /></label>
            <label className="field">التأخير بعد<small>دقائق حتى يُلوَّن الطلب متأخرًا</small>
              <input name="late" type="number" min={1} max={600} defaultValue={current?.late_minutes ?? 15} required /></label>
            {error && <p className="error" role="alert">{error}</p>}
            <div className="actions full">
              <button className="btn go" disabled={busy}>حفظ</button>
              <button type="button" className="btn quiet" onClick={() => setEdit(null)}>إلغاء</button>
            </div>
          </form>
        </Modal>
      )}
    </>
  )
}

function Categories({ initial, head }: { initial: Category[]; head: HeadInfo }) {
  const [list, setList] = useState(initial)
  const [edit, setEdit] = useState<Category | 'new' | null>(null)
  const { error, busy, run } = useAction<{ categories: Category[] }>('/api/admin/categories', (r) => setList(r.categories))
  const current = edit === 'new' ? null : edit
  return (
    <>
      <Head title={head.label} lead={head.lead}>
        <button className="btn go" onClick={() => setEdit('new')}><Icon name="plus" />نشاط</button>
      </Head>
      <section className="panel">
        {list.length ? (
          <table className="table">
            <thead><tr><th>النشاط</th><th>عبارة الجاهزية</th><th /></tr></thead>
            <tbody>
              {list.map((c) => (
                <tr key={c.id}>
                  <td><b>{c.name}</b></td>
                  <td data-l="عبارة الجاهزية">{c.ready_text ?? 'طلبك جاهز'}</td>
                  <td className="end">
                    <button className="btn quiet sm" onClick={() => setEdit(c)}>تعديل</button>{' '}
                    <button className="btn stop sm" onClick={async () => { if (await ask({ tone: 'danger', title: `حذف نشاط «${c.name}»؟`, text: 'المحلات التي اختارته تصبح بلا نشاط.', ok: 'حذف', cancel: 'تراجع' })) void run({ remove: c.id }) }}>حذف</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <p className="empty">لا توجد أنشطة بعد. أضف نشاطًا مثل «مطعم» أو «مقهى».</p>}
        {!edit && error && <p className="error" role="alert">{error}</p>}
      </section>
      {edit && (
        <Modal title={current ? `تعديل «${current.name}»` : 'نشاط جديد'} onClose={() => setEdit(null)}>
          <form className="fields" onSubmit={(e) => { e.preventDefault(); void run({ ...form(e), id: current?.id }, () => setEdit(null)) }}>
            {!current && <label className="field full">اسم النشاط
              <input name="name" maxLength={40} placeholder="مثل: مطعم، مقهى، حلاق" required /></label>}
            <label className="field full">عبارة الجاهزية<small>تظهر للعميل عند الجاهزية. فارغة تعني «طلبك جاهز»</small>
              <input name="readyText" maxLength={40} list="ready-ideas" placeholder="طلبك جاهز" defaultValue={current?.ready_text ?? ''} /></label>
            <datalist id="ready-ideas">
              <option value="طلبك جاهز" /><option value="تفضل، جاء دورك" /><option value="حان موعد استلامك" /><option value="سيارتك جاهزة" />
            </datalist>
            {error && <p className="error" role="alert">{error}</p>}
            <div className="actions full">
              <button className="btn go" disabled={busy}>حفظ</button>
              <button type="button" className="btn quiet" onClick={() => setEdit(null)}>إلغاء</button>
            </div>
          </form>
        </Modal>
      )}
    </>
  )
}

function Members({ initial, me, head }: { initial: Admin[]; me: string; head: HeadInfo }) {
  const [list, setList] = useState(initial)
  const [edit, setEdit] = useState<Admin | 'new' | null>(null)
  const { error, busy, run } = useAction<{ members: Admin[] }>('/api/admin/members', (r) => setList(r.members))
  const current = edit === 'new' ? null : edit
  return (
    <>
      <Head title={head.label} lead={head.lead}>
        <button className="btn go" onClick={() => setEdit('new')}><Icon name="plus" />عضو</button>
      </Head>
      <section className="panel">
        <table className="table">
          <thead><tr><th>الاسم</th><th>اسم المستخدم</th><th>الدور</th><th /></tr></thead>
          <tbody>
            {list.map((a) => (
              <tr key={a.id}>
                <td><b>{a.name}</b>{a.id === me && <small> (أنت)</small>}</td>
                <td data-l="اسم المستخدم"><bdi dir="ltr">{a.username}</bdi></td>
                <td data-l="الدور"><span className={`pill${a.role === 'supervisor' ? ' bell' : ''}`}>{a.role === 'supervisor' ? 'مشرف' : 'مشغّل'}</span></td>
                <td className="end">
                  <button className="btn quiet sm" onClick={() => setEdit(a)}>تعديل</button>{' '}
                  {a.id !== me && <button className="btn stop sm" onClick={async () => { if (await ask({ tone: 'danger', title: `حذف العضو «${a.name}»؟`, text: 'لن يستطيع الدخول للإدارة بعد الحذف.', ok: 'حذف', cancel: 'تراجع' })) void run({ remove: a.id }) }}>حذف</button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!edit && error && <p className="error" role="alert">{error}</p>}
      </section>
      {edit && (
        <Modal title={current ? `تعديل «${current.name}»` : 'عضو جديد'} onClose={() => setEdit(null)}>
          <form className="fields" onSubmit={(e) => { e.preventDefault(); void run({ ...form(e), id: current?.id }, () => setEdit(null)) }}>
            <label className="field">الاسم<input name="name" maxLength={60} defaultValue={current?.name} required /></label>
            <label className="field">الدور
              <select name="role" defaultValue={current?.role ?? 'operator'}>
                <option value="operator">مشغّل: المحلات فقط</option><option value="supervisor">مشرف: كل الصلاحيات</option>
              </select></label>
            {!current && <label className="field">اسم المستخدم<small>بالإنجليزي، للدخول</small>
              <input name="username" dir="ltr" autoCapitalize="none" pattern="[A-Za-z0-9._\-]{3,30}" required /></label>}
            <label className={`field${current ? ' full' : ''}`}>كلمة المرور<small>{current ? 'اتركها فارغة لتبقى كما هي' : '8 أحرف على الأقل'}</small>
              <input name="password" type="password" dir="ltr" minLength={8} autoComplete="new-password" required={!current} /></label>
            {error && <p className="error" role="alert">{error}</p>}
            <div className="actions full">
              <button className="btn go" disabled={busy}>حفظ</button>
              <button type="button" className="btn quiet" onClick={() => setEdit(null)}>إلغاء</button>
            </div>
          </form>
        </Modal>
      )}
    </>
  )
}

const SUB_STATE: Record<string, { label: string; cls: string }> = {
  off: { label: 'مفتوح', cls: '' }, free: { label: 'مجاني', cls: 'on' }, trial: { label: 'تجربة', cls: 'on' }, active: { label: 'مدفوع', cls: 'on' },
  due: { label: 'يقترب', cls: 'bell' }, expired: { label: 'منتهٍ', cls: 'stop' },
}
const shortDate = (t: number) => new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn', { day: 'numeric', month: 'short', year: 'numeric' }).format(t)
const fullName = (x: ShopRow) => (x.org_name ? `${x.org_name}، ${x.name}` : x.name)

/** الاشتراكات: الإعدادات العامة (تفعيل، سعر، تجربة، طريقة التجديد)، ثم اشتراك كل محل وفرع */
function Subs({ initialShops, initialConfig, head }: { initialShops: ShopRow[]; initialConfig: SubsConfig; head: HeadInfo }) {
  const [shops, setShops] = useState(initialShops)
  const [cfg, setCfg] = useState(initialConfig)
  const [saved, setSaved] = useState('')
  const [renew, setRenew] = useState<ShopRow | null>(null)
  const { error, busy, run } = useAction<{ config: SubsConfig; shops: ShopRow[] }>('/api/admin/subs', (r) => { setCfg(r.config); setShops(r.shops) })
  const counts = shops.reduce<Record<string, number>>((n, x) => { const st = subOf(x, cfg).state; n[st] = (n[st] ?? 0) + 1; return n }, {})
  return (
    <>
      <Head title={head.label} lead={head.lead} />
      <details className="fold tint-amber" open={!cfg.on}>
        <summary><span className="chip"><Icon name="card" /></span><span className="tt">إعدادات الاشتراك
          <small>{cfg.on ? `مفعّل: ${priceText(cfg)}، تجربة ${cfg.trialDays} يومًا` : 'غير مفعّل: كل المحلات مفتوحة ولا يظهر لها شيء'}</small></span></summary>
        <form className="in" onSubmit={(e) => { e.preventDefault(); setSaved(''); void run({ action: 'config', ...form(e), on: (e.currentTarget.elements.namedItem('on') as HTMLInputElement).checked }, () => setSaved('تم حفظ الإعدادات.')) }}>
          <label className="check"><input type="checkbox" name="on" defaultChecked={cfg.on} />تفعيل الاشتراكات</label>
          <p className="note">قبل التفعيل لا يرى المحل تبويب الاشتراك ولا أي تنبيه. عند التفعيل تبدأ فترة التجربة لكل المحلات الموجودة، ولكل فرع اشتراكه وحده.</p>
          <div className="fields">
            <label className="field">سعر الشهر (ريال)<small>لكل محل أو فرع</small>
              <input name="price" type="number" inputMode="decimal" min={0} step="0.01" defaultValue={cfg.price || ''} required /></label>
            <label className="field">فترة التجربة (أيام)<small>مجانية قبل أول دفع</small>
              <input name="trialDays" type="number" inputMode="numeric" min={0} max={365} defaultValue={cfg.trialDays} required /></label>
            <label className="field full">طريقة التجديد<small>تظهر للمحل، مثل رقم واتساب أو حساب التحويل</small>
              <input name="contact" maxLength={160} defaultValue={cfg.contact} placeholder="واتساب 05xxxxxxxx" /></label>
          </div>
          <div className="actions">
            <button className="btn go" disabled={busy}>حفظ الإعدادات</button>
            {saved && <p className="ok" role="status">{saved}</p>}
            {!renew && error && <p className="error" role="alert">{error}</p>}
          </div>
        </form>
      </details>
      {cfg.on && (
        <div className="tiles">
          {(['trial', 'active', 'due', 'expired', 'free'] as const).map((k, i) => (
            <div key={k} className={`tile tint-${['sky', 'mint', 'amber', 'rose', 'lilac'][i]}`}>
              <span className="v">{counts[k] ?? 0}</span><span className="l">{SUB_STATE[k].label}</span>
            </div>
          ))}
        </div>
      )}
      <section className="panel">
        <h2>اشتراك كل محل وفرع</h2>
        {!cfg.on && <p className="note">فعّل الاشتراكات لتبدأ الحالات. يمكنك من الآن تجديد محل أو جعله مجانيًا.</p>}
        <ul className="rows">
          {shops.map((x) => {
            const st = subOf(x, { ...cfg, on: true })
            return (
              <li key={x.id}>
                <span className="t">{fullName(x)}<small>{st.plan === 'free' ? 'لا ينتهي' : st.until ? `${st.state === 'expired' ? 'انتهى' : 'ينتهي'} ${shortDate(st.until)}${st.state !== 'expired' ? `، بعد ${st.daysLeft} يوم` : ''}` : ''}</small></span>
                <span className={`pill ${SUB_STATE[st.state].cls}`}>{SUB_STATE[st.state].label}</span>
                <button className="btn quiet sm" onClick={() => setRenew(x)}>إدارة</button>
              </li>
            )
          })}
          {!shops.length && <li>لا توجد محلات بعد.</li>}
        </ul>
      </section>
      {renew && (
        <Modal title={`اشتراك «${fullName(renew)}»`} onClose={() => setRenew(null)}>
          <form className="fields" onSubmit={(e) => { e.preventDefault(); void run({ action: 'renew', shop: renew.id, ...form(e) }, () => setRenew(null)) }}>
            <label className="field full">تجديد مدفوع<small>يُضاف على ما تبقى من المدة، ويُسجَّل في السجل بسعر {priceText(cfg)}</small>
              <select name="months" defaultValue="1">
                {[1, 3, 6, 12].map((m) => <option key={m} value={m}>{m} شهر ({Math.round(m * cfg.price * 100) / 100} ريال)</option>)}
              </select></label>
            {error && <p className="error" role="alert">{error}</p>}
            <div className="actions full">
              <button className="btn go" disabled={busy}>تجديد</button>
              <button type="button" className="btn quiet" disabled={busy} onClick={() => run({ action: 'free', shop: renew.id, free: renew.sub_plan !== 'free' }, () => setRenew(null))}>
                {renew.sub_plan === 'free' ? 'إلغاء المجانية' : 'جعله مجانيًا'}</button>
              <button type="button" className="btn stop" disabled={busy} onClick={async () => {
                if (await ask({ tone: 'danger', title: `إيقاف اشتراك «${renew.name}»؟`, text: 'تتوقف إضافة الطلبات عنده فورًا. لا يُحذف شيء، ويعود بالتجديد.', ok: 'إيقاف', cancel: 'تراجع' })) void run({ action: 'stop', shop: renew.id }, () => setRenew(null))
              }}>إيقاف الاشتراك</button>
            </div>
          </form>
        </Modal>
      )}
    </>
  )
}

/** إحصائيات المنصة: أرقام آخر 30 يومًا، والطلبات لكل يوم، وأعلى المحلات، وحالات الاشتراك */
const day = (t: number | null) => (t ? new Date(t).toLocaleDateString('ar-SA-u-ca-gregory-nu-latn', { day: 'numeric', month: 'short' }) : '—')
function CustomerStats({ c, canEdit }: { c: Customers; canEdit: boolean }) {
  const [vip, setVip] = useState(c.vip)
  const [draft, setDraft] = useState(c.vip ? String(c.vip) : '')
  const save = useAction<{ vip: number }>('/api/admin/customers', (r) => { setVip(r.vip); location.reload() })
  const t = c.totals
  const tiles = [
    { label: 'عملاء مسجلون', value: t.registered, icon: 'users', tint: 'sky' },
    { label: 'استخدموا الخدمة', value: t.used, icon: 'list', tint: 'mint' },
    { label: 'نشطون في 30 يومًا', value: t.active, icon: 'clock', tint: 'teal' },
    { label: 'عادوا أكثر من مرة', value: t.repeat, icon: 'chart', tint: 'lilac' },
    { label: 'إجمالي الاستخدامات', value: t.uses, icon: 'card', tint: 'amber' },
    { label: 'عملاء مميزون', value: vip ? t.vips : '—', icon: 'star', tint: 'rose' },
  ]
  return (
    <>
      <div className="tiles">
        {tiles.map((x) => (
          <div key={x.label} className={`tile tint-${x.tint}`}>
            <span className="ico"><Icon name={x.icon} /></span><span className="v">{x.value}</span><span className="l">{x.label}</span>
          </div>
        ))}
      </div>
      <p className="note">حفظوا الرمز في المحفظة: {t.wallet}. فعّلوا التنبيهات: {t.alerts}. الاستخدام هو طلب رُبط بالعميل ولم يُلغَ.</p>
      {canEdit && (
        <details className="fold tint-rose">
          <summary><span className="chip"><Icon name="star" /></span><span className="tt">العميل المميز<small>{vip ? `من وصل ${vip} استخدامًا` : 'غير مفعّل'}</small></span></summary>
          <form className="in" onSubmit={(e) => { e.preventDefault(); void save.run({ vip: draft }) }}>
            <label className="field">عدد الاستخدامات<small>من يصله يُعلَّم «مميز» هنا وفي صفحة رمزه. اتركه فارغًا لإيقافه</small>
              <input type="number" inputMode="numeric" min={0} max={10000} value={draft} placeholder="مثل 10" onChange={(e) => setDraft(e.target.value)} /></label>
            {save.error && <p className="error" role="alert">{save.error}</p>}
            <div className="actions"><button className="btn go" disabled={save.busy}>حفظ</button></div>
          </form>
        </details>
      )}
      <section className="panel">
        <h2>الأكثر استخدامًا</h2>
        {c.list.length ? (
          <ul className="custs">
            {c.list.map((r, i) => (
              <li key={i}>
                <span className="rk">{i + 1}</span>
                <span className="who2"><b>{r.no ? `عميل ${r.no}` : 'عميل بلا رمز'}{r.phone && <bdi dir="ltr">{r.phone}</bdi>}{r.vip && <em>مميز</em>}</b>
                  <small>آخر استخدام {day(r.last)}{r.since ? `، مسجل منذ ${day(r.since)}` : ''}{r.wallet ? '، في المحفظة' : ''}{r.alerts ? '، التنبيهات مفعّلة' : ''}</small>
                  <small className="pl">{r.places.map((p) => `${p.name} (${p.n})`).join('، ')}</small></span>
                <span className="us"><b>{r.uses}</b><small>استخدام</small></span>
              </li>
            ))}
          </ul>
        ) : <p className="note">لا عملاء بعد. يظهرون هنا بعد أول طلب يُربط برمز عميل.</p>}
        {c.list.length === 50 && <p className="note">تُعرض أعلى 50 عميلًا.</p>}
      </section>
    </>
  )
}

function PlatformStats({ p, shops, subs }: { p: Platform; shops: ShopRow[]; subs: SubsConfig }) {
  const max = Math.max(1, ...p.days.map((d) => d.n))
  const top = Math.max(1, ...p.top.map((t) => t.n))
  const tiles = [
    { label: 'طلبات 30 يومًا', value: p.month, icon: 'list', tint: 'mint' },
    { label: 'طلبات 7 أيام', value: p.week, icon: 'chart', tint: 'sky' },
    { label: 'متوسط التجهيز', value: p.prep ?? '—', unit: 'دقيقة', icon: 'clock', tint: 'amber' },
    { label: 'متوسط التقييم', value: p.stars ?? '—', unit: 'من 5', icon: 'star', tint: 'rose' },
    { label: 'بطاقات العملاء', value: p.customers, icon: 'users', tint: 'lilac' },
    { label: 'إيراد 30 يومًا', value: p.revenue, unit: 'ريال', icon: 'card', tint: 'teal' },
  ]
  const states = shops.reduce<Record<string, number>>((n, x) => { const st = subOf(x, subs).state; n[st] = (n[st] ?? 0) + 1; return n }, {})
  return (
    <>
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
        <ol className="bars" aria-label="عدد الطلبات لكل يوم">
          {p.days.map((d) => (
            <li key={d.day} title={`${d.day}: ${d.n} طلب`}>
              <span className="n">{d.n || ''}</span>
              <span className="bar" style={{ blockSize: `${Math.round((d.n / max) * 100)}%` }} />
              <span className="d">{Number(d.day.slice(8))}</span>
            </li>
          ))}
        </ol>
        <p className="note">الرقم تحت كل عمود يوم الشهر. مُسلَّم: {p.delivered}، ملغى: {p.cancelled} (آخر 30 يومًا).</p>
      </section>
      <section className="panel">
        <h2>أعلى المحلات في 30 يومًا</h2>
        {p.top.length ? (
          <ul className="hbars">
            {p.top.map((t) => (
              <li key={t.name}><span className="nm">{t.name}</span><span className="tr"><span style={{ inlineSize: `${Math.round((t.n / top) * 100)}%` }} /></span><b>{t.n}</b></li>
            ))}
          </ul>
        ) : <p className="note">لا طلبات بعد.</p>}
      </section>
      {subs.on && (
        <section className="panel">
          <h2>الاشتراكات</h2>
          <p>{(['trial', 'active', 'due', 'expired', 'free'] as const).map((k) => `${SUB_STATE[k].label}: ${states[k] ?? 0}`).join('، ')}.</p>
          <p className="note">إجمالي الإيراد المسجَّل: {p.revenue_all} ريال.</p>
        </section>
      )}
    </>
  )
}
