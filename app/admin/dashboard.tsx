'use client'
import { useState } from 'react'
import type { Admin, ShopRow } from '@/lib/admin'
import { api } from '../client'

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

export function AdminLogin({ first }: { first: boolean }) {
  const [error, setError] = useState('')
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); setError('')
    try { await api('/api/admin/login', form(e)); location.reload() } catch (err) { setError((err as Error).message) }
  }
  return (
    <form className="form" onSubmit={submit}>
      <h1>الإدارة العامة</h1>
      {first && <p>مرة واحدة فقط: أنشئ حسابك. بعدها تدخل باسم المستخدم وكلمة المرور فقط.</p>}
      {first && <label>مفتاح الإدارة<small>ADMIN_KEY الذي وضعته في Cloudflare</small>
        <input name="key" type="password" dir="ltr" autoComplete="off" required /></label>}
      <label>اسم المستخدم{first && <small>تختاره الآن، بالإنجليزي مثل mohamad</small>}
        <input name="username" dir="ltr" autoCapitalize="none" autoComplete="username" required /></label>
      <label>كلمة المرور{first && <small>تختارها الآن، 8 أحرف على الأقل</small>}
        <input name="password" type="password" dir="ltr" minLength={first ? 8 : undefined} autoComplete={first ? 'new-password' : 'current-password'} required /></label>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="btn">{first ? 'إنشاء الحساب والدخول' : 'دخول'}</button>
    </form>
  )
}

type Tab = 'home' | 'shops' | 'categories' | 'members'
type Stats = { orgs: number; branches: number; today: number; ready_avg: number | null; members: number; categories: number }

export default function Dashboard({ tab, me, rights, stats, shops, categories, members }: {
  tab: Tab; me: Admin & { roleName: string }
  rights: { categories: boolean; members: boolean }
  stats: Stats; shops: ShopRow[]; categories: Category[]; members: Admin[]
}) {
  const nav: { id: Tab; label: string; icon: string; show: boolean }[] = [
    { id: 'home', label: 'الرئيسية', icon: '◧', show: true },
    { id: 'shops', label: 'المحلات', icon: '🏪', show: true },
    { id: 'categories', label: 'الأنشطة', icon: '🏷️', show: rights.categories },
    { id: 'members', label: 'الأعضاء', icon: '👥', show: rights.members },
  ]
  return (
    <div className="dash">
      <aside className="side">
        <div className="brand-row"><img src="/icon-192.png" alt="" /><b>رِنّ</b><small>الإدارة العامة</small></div>
        <nav>
          {nav.filter((n) => n.show).map((n) => (
            <a key={n.id} href={n.id === 'home' ? '/admin' : `/admin?tab=${n.id}`} aria-current={tab === n.id ? 'page' : undefined}>
              <span aria-hidden>{n.icon}</span>{n.label}
            </a>
          ))}
        </nav>
        <div className="me">
          <span><b>{me.name}</b><small>{me.roleName}</small></span>
          <button onClick={async () => { await api('/api/admin/logout', {}); location.reload() }}>خروج</button>
        </div>
      </aside>
      <main className="pane">
        <h1>{nav.find((n) => n.id === tab)!.label}</h1>
        {tab === 'home' && <Home stats={stats} shops={shops} rights={rights} />}
        {tab === 'shops' && <Shops initial={shops} categories={categories} />}
        {tab === 'categories' && <Categories initial={categories} />}
        {tab === 'members' && <Members initial={members} me={me.id} />}
      </main>
    </div>
  )
}

function Home({ stats, shops, rights }: { stats: Stats; shops: ShopRow[]; rights: { categories: boolean; members: boolean } }) {
  const busy = [...shops].filter((s) => s.orders_today > 0).sort((a, b) => b.orders_today - a.orders_today).slice(0, 5)
  const tiles = [
    { label: 'المنشآت', value: stats.orgs, href: '/admin?tab=shops' },
    { label: 'الفروع', value: stats.branches, href: '/admin?tab=shops' },
    { label: 'طلبات آخر 24 ساعة', value: stats.today },
    { label: 'متوسط التجهيز', value: stats.ready_avg == null ? '—' : `${stats.ready_avg} د` },
    ...(rights.members ? [{ label: 'الأعضاء', value: stats.members, href: '/admin?tab=members' }] : []),
    ...(rights.categories ? [{ label: 'الأنشطة', value: stats.categories, href: '/admin?tab=categories' }] : []),
  ]
  return (
    <>
      <div className="tiles">
        {tiles.map((t) => {
          const body = <><span className="v">{t.value}</span><span className="l">{t.label}</span></>
          return t.href ? <a key={t.label} className="tile" href={t.href}>{body}</a> : <div key={t.label} className="tile">{body}</div>
        })}
      </div>
      <div className="quick">
        <a className="btn go" href="/admin?tab=shops&new=1">+ منشأة أو فرع</a>
        {rights.categories && <a className="btn quiet" href="/admin?tab=categories">+ نشاط</a>}
        {rights.members && <a className="btn quiet" href="/admin?tab=members">+ عضو</a>}
      </div>
      <section className="set">
        <h2>الأكثر طلبات اليوم</h2>
        {busy.length ? (
          <ol className="rank">
            {busy.map((s) => (
              <li key={s.id}><span>{s.org_name ? `${s.org_name} · ${s.name}` : s.name}</span><b>{s.orders_today}</b></li>
            ))}
          </ol>
        ) : <p>لا طلبات في آخر 24 ساعة.</p>}
      </section>
    </>
  )
}

const ago = (t: number | null) => {
  if (!t) return 'لا طلبات بعد'
  const d = Math.floor((Date.now() - t) / 86_400_000)
  return d < 1 ? 'آخر طلب اليوم' : `آخر طلب منذ ${d} يوم`
}

function Shops({ initial, categories }: { initial: ShopRow[]; categories: Category[] }) {
  const [shops, setShops] = useState(initial)
  const [edit, setEdit] = useState<ShopRow | 'new' | null>(() =>
    typeof location !== 'undefined' && new URLSearchParams(location.search).has('new') ? 'new' : null)
  const { error, busy, run } = useAction<{ shops: ShopRow[] }>('/api/admin/shops', (r) => setShops(r.shops))
  const current = edit === 'new' ? null : edit
  const [org, setOrg] = useState('')
  const isBranch = current ? !!current.org_id : !!org
  return (
    <section className="set">
      <h2>{shops.filter((x) => !x.org_id).length} منشأة · {shops.filter((x) => x.org_id).length} فرع</h2>
      {edit ? (
        <form key={current?.id ?? 'new'} className="set-form" onSubmit={(e) => { e.preventDefault(); void run({ ...form(e), id: current?.id }, () => setEdit(null)) }}>
          <h3>{current ? `تعديل «${current.name}»` : 'محل جديد'}</h3>
          {!current && <label>يتبع<small>فرع لمنشأة موجودة يأخذ شعارها واسمها وولاءها، وله موقعه ودخوله</small>
            <select name="org" value={org} onChange={(e) => setOrg(e.target.value)}>
              <option value="">منشأة جديدة (رئيسية)</option>
              {shops.filter((s) => !s.org_id).map((s) => <option key={s.id} value={s.id}>فرع لـ «{s.name}»</option>)}
            </select></label>}
          <label>{isBranch ? 'اسم الفرع' : 'اسم المنشأة'}<input name="name" maxLength={60} defaultValue={current?.name}
            placeholder={isBranch ? 'مثل: فرع العليا' : undefined} required /></label>
          {!current && <label>رمز المحل<small>للدخول، بالإنجليزي مثل qahwa-1</small>
            <input name="slug" dir="ltr" autoCapitalize="none" pattern="[A-Za-z0-9\-]{2,60}" required /></label>}
          {!isBranch && <label>النشاط<select name="category" defaultValue={categories.find((c) => c.name === current?.category)?.id ?? ''}>
            <option value="">بلا نشاط</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select></label>}
          <label>كلمة مرور المحل<small>{current ? 'اتركها فارغة لتبقى كما هي' : '4 أحرف على الأقل'}</small>
            <input name="password" type="password" dir="ltr" minLength={4} autoComplete="new-password" required={!current} /></label>
          <label>ساعة بداية اليوم<small>عندها يعود الترقيم إلى 1</small>
            <input name="dayStart" type="number" min={0} max={23} defaultValue={5} required /></label>
          <label>دقائق حتى يُعد الطلب متأخرًا<input name="late" type="number" min={1} max={600} defaultValue={15} required /></label>
          {error && <p className="error" role="alert">{error}</p>}
          <button className="btn go" disabled={busy}>حفظ</button>
          <button type="button" className="btn quiet" onClick={() => setEdit(null)}>إلغاء</button>
        </form>
      ) : <button className="btn go" onClick={() => { setOrg(''); setEdit('new') }}>+ منشأة أو فرع</button>}
      <ul className="shops">
        {shops.map((s) => (
          <li key={s.id} className={s.org_id ? 'branch' : ''}>
            {s.has_logo ? <img src={`/api/logo/${s.org_id ?? s.id}`} alt="" /> : <span className="ph" aria-hidden>🏪</span>}
            <span><b>{s.org_id ? `↳ ${s.name}` : s.name}</b><small dir="auto">{s.org_id ? `فرع لـ ${s.org_name} · ` : ''}{s.slug} · {s.category ?? 'بلا نشاط'} · {s.orders_today} طلب اليوم · {ago(s.last_order)}{s.loyalty ? ' · ولاء ✓' : ''}</small></span>
            <button className="btn quiet" onClick={() => setEdit(s)}>تعديل</button>
          </li>
        ))}
        {!shops.length && <li>لا توجد محلات بعد.</li>}
      </ul>
    </section>
  )
}

function Categories({ initial }: { initial: Category[] }) {
  const [list, setList] = useState(initial)
  const { error, busy, run } = useAction<{ categories: Category[] }>('/api/admin/categories', (r) => setList(r.categories))
  return (
    <section className="set">
      <p>يختار كل محل نشاطه منها. عبارة الجاهزية تظهر للعميل، ويمكن للمحل تغييرها لنفسه.</p>
      <form className="set-form" onSubmit={(e) => { e.preventDefault(); const f = e.currentTarget; void run(form(e), () => f.reset()) }}>
        <label>نشاط جديد<input name="name" maxLength={40} placeholder="مثل: مطعم، مقهى، حلاق" required /></label>
        <label>عبارة الجاهزية<small>فارغة تعني «طلبك جاهز»</small>
          <input name="readyText" maxLength={40} list="ready-ideas" placeholder="طلبك جاهز" /></label>
        <datalist id="ready-ideas">
          <option value="طلبك جاهز" /><option value="تفضل، جاء دورك" /><option value="حان موعد استلامك" /><option value="سيارتك جاهزة" />
        </datalist>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn go" disabled={busy}>إضافة</button>
      </form>
      <ul className="cats">
        {list.map((c) => (
          <li key={c.id}><span>{c.name}<small> · {c.ready_text ?? 'طلبك جاهز'}</small></span>
            <button type="button" className="btn quiet" onClick={() => {
              const t = prompt(`عبارة الجاهزية لـ«${c.name}» (فارغة = طلبك جاهز)`, c.ready_text ?? '')
              if (t !== null) void run({ id: c.id, readyText: t })
            }}>تعديل</button>
            <button type="button" className="btn quiet"
              onClick={() => { if (confirm(`حذف «${c.name}»؟ المحلات التي اختارته تصبح بلا نشاط.`)) void run({ remove: c.id }) }}>حذف</button>
          </li>
        ))}
        {!list.length && <li>لا توجد أنشطة بعد.</li>}
      </ul>
    </section>
  )
}

function Members({ initial, me }: { initial: Admin[]; me: string }) {
  const [list, setList] = useState(initial)
  const [edit, setEdit] = useState<Admin | 'new' | null>(null)
  const { error, busy, run } = useAction<{ members: Admin[] }>('/api/admin/members', (r) => setList(r.members))
  const current = edit === 'new' ? null : edit
  return (
    <section className="set">
      <p><b>المشرف:</b> كل الصلاحيات (المحلات والأنشطة والأعضاء). <b>المشغّل:</b> المحلات فقط.</p>
      {edit ? (
        <form key={current?.id ?? 'new'} className="set-form" onSubmit={(e) => { e.preventDefault(); void run({ ...form(e), id: current?.id }, () => setEdit(null)) }}>
          <h3>{current ? `تعديل «${current.name}»` : 'عضو جديد'}</h3>
          <label>الاسم<input name="name" maxLength={60} defaultValue={current?.name} required /></label>
          {!current && <label>اسم المستخدم<small>بالإنجليزي، للدخول</small>
            <input name="username" dir="ltr" autoCapitalize="none" pattern="[A-Za-z0-9._\-]{3,30}" required /></label>}
          <label>الدور<select name="role" defaultValue={current?.role ?? 'operator'}>
            <option value="operator">مشغّل</option><option value="supervisor">مشرف</option>
          </select></label>
          <label>كلمة المرور<small>{current ? 'اتركها فارغة لتبقى كما هي' : '8 أحرف على الأقل'}</small>
            <input name="password" type="password" dir="ltr" minLength={8} autoComplete="new-password" required={!current} /></label>
          {error && <p className="error" role="alert">{error}</p>}
          <button className="btn go" disabled={busy}>حفظ</button>
          <button type="button" className="btn quiet" onClick={() => setEdit(null)}>إلغاء</button>
        </form>
      ) : <button className="btn go" onClick={() => setEdit('new')}>+ عضو جديد</button>}
      {!edit && error && <p className="error" role="alert">{error}</p>}
      <ul className="cats">
        {list.map((a) => (
          <li key={a.id}><span>{a.name}<small dir="auto"> · {a.username} · {a.role === 'supervisor' ? 'مشرف' : 'مشغّل'}{a.id === me ? ' (أنت)' : ''}</small></span>
            <button type="button" className="btn quiet" onClick={() => setEdit(a)}>تعديل</button>
            {a.id !== me && <button type="button" className="btn quiet"
              onClick={() => { if (confirm(`حذف «${a.name}»؟`)) void run({ remove: a.id }) }}>حذف</button>}
          </li>
        ))}
      </ul>
    </section>
  )
}
