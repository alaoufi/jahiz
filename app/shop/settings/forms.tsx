'use client'
import { useState } from 'react'
import { ApiError, api } from '../../client'
import { ask } from '../../dialog'
import { Icon } from '../../ui'
import { ShopShell } from '../nav'

/** يقرأ الإحداثيات من رابط خرائط قوقل (@24.7,46.6 أو q=24.7,46.6) أو من نص «24.7, 46.6» */
export function parseCoords(text: string): [number, number] | null {
  const t = decodeURIComponent(text.trim())
  const m = t.match(/@(-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)/) ?? t.match(/!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/)
    ?? t.match(/(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)/)
  if (!m) return null
  const lat = Number(m[1]), lng = Number(m[2])
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? [lat, lng] : null
}

type Place = { lat: number | null; lng: number | null; welcome: string | null }
type Loyalty = { on: boolean; goal: number; reward: string; days: number | null }
/** logo: 0 بلا شعار، وإلا رقم يتغير مع كل تحديث */
type Profile = { id: string; name: string; category: string | null; logo: number; ready: string | null; thanks: string | null }
type Branch = { id: string; name: string; main: number; loyalty_off: number }
export type SettingsProps = {
  shop: { place: Place; loyalty: Loyalty; profile: Profile }
  categories: { id: string; name: string; ready_text: string | null }[]
  branch: string | null; branches: Branch[]; subs: boolean
  /** التسلسل الآلي لرقم الطلب مفعّل؟ */
  seq: boolean
}

/** إدارة المحل: هوية المحل، ثم بطاقة الولاء، ثم الموقع. الفرع يرى الموقع فقط */
export default function ShopSettings({ shop: initial, categories, branch, branches, subs, seq }: SettingsProps) {
  const [shop, setShop] = useState(initial)
  const logo = shop.profile.logo ? `/api/logo/${shop.profile.id}?v=${shop.profile.logo}` : '/icon-192.png'
  return (
    <ShopShell subs={subs} current="settings" name={shop.profile.name} logo={logo} sub={branch ?? 'إدارة المحل'}>
        <header className="pane-head"><div>
          <h1>{branch ? `إدارة ${branch}` : 'إدارة المحل'}</h1>
          <p>{branch ? 'هذا فرع: الشعار والاسم والنشاط والعبارة والولاء تُدار من حساب المنشأة الرئيسية.' : 'ما يراه عميلك: الشعار والاسم والعبارات، وبطاقة الولاء، وموقع المحل.'}</p>
        </div></header>
        {!branch && <ProfileForm profile={shop.profile} categories={categories} onSaved={(profile) => setShop({ ...shop, profile })} />}
        {!branch && <LoyaltyForm loyalty={shop.loyalty} branches={branches} onSaved={(loyalty) => setShop({ ...shop, loyalty })} />}
        <NumberingForm seq={seq} />
        <Section id="poster" icon="card" tint="mint" title="ملصق التسجيل" lead="رمز يمسحه العميل الجديد مرة واحدة">
          <p className="note">ضعه عند الكاشير. العميل الجديد يمسحه بكاميرا جواله فيحصل على رمزه الثابت ويحفظه، وبعدها يعرض رمزه فقط.</p>
          <div className="actions"><a className="btn go" href="/poster" target="_blank" rel="noopener">فتح الملصق للطباعة</a></div>
        </Section>
        <PlaceForm name={shop.profile.name} place={shop.place} branchOnly={!!branch} onSaved={(place) => setShop({ ...shop, place })} />
    </ShopShell>
  )
}

/** قسم قابل للطي: العنوان ووصفه في السطر، والحقول تظهر عند الفتح */
function Section({ id, title, lead, open, icon, tint, children }: { id: string; title: string; lead: string; open?: boolean; icon: string; tint: string; children: React.ReactNode }) {
  return (
    <details className={`fold tint-${tint}`} id={id} open={open} name="settings">
      <summary><span className="chip"><Icon name={icon} /></span><span className="tt">{title}<small>{lead}</small></span></summary>
      <div className="in">{children}</div>
    </details>
  )
}

/** يصغّر الصورة إلى مربع 192 بكسل PNG قبل الرفع */
async function squareLogo(file: File) {
  const img = await createImageBitmap(file)
  const c = document.createElement('canvas')
  c.width = c.height = 192
  const side = Math.min(img.width, img.height)
  c.getContext('2d')!.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, 192, 192)
  return c.toDataURL('image/png')
}

function useSave() {
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const save = async <T,>(url: string, data: object, done: string): Promise<T | null> => {
    setBusy(true)
    try { const r = await api<T>(url, data); setNote(done); return r }
    catch (e) { setNote(e instanceof ApiError ? e.message : 'تعذّر الحفظ، حاول مرة أخرى.'); return null }
    finally { setBusy(false) }
  }
  return { note, setNote, busy, save }
}

function ProfileForm({ profile, categories, onSaved }: {
  profile: Profile; categories: SettingsProps['categories']; onSaved: (p: Profile) => void
}) {
  const [name, setName] = useState(profile.name)
  const [category, setCategory] = useState(profile.category ?? '')
  const [ready, setReady] = useState(profile.ready ?? '')
  const [thanks, setThanks] = useState(profile.thanks ?? '')
  const [logo, setLogo] = useState<string | null | undefined>(undefined) // undefined: بلا تغيير
  const { note, setNote, busy, save } = useSave()
  const catReady = categories.find((c) => c.id === category)?.ready_text ?? 'طلبك جاهز'
  const preview = logo ?? (logo === undefined && profile.logo ? `/api/logo/${profile.id}?v=${profile.logo}` : null)
  return (
    <Section id="profile" icon="store" tint="sky" open title="هوية المحل" lead="الشعار والاسم والنشاط والعبارة">
      <div className="logo-pick">
        {preview ? <img src={preview} alt="شعار المحل" /> : <span className="ph"><Icon name="store" /></span>}
        <label className="btn quiet sm">{preview ? 'تغيير الشعار' : 'إضافة شعار'}
          <input type="file" accept="image/*" hidden onChange={async (e) => {
            const f = e.target.files?.[0]
            if (f) try { setLogo(await squareLogo(f)) } catch { setNote('تعذّر قراءة الصورة.') }
          }} /></label>
        {preview && <button className="btn stop sm" onClick={() => setLogo(null)}>حذف الشعار</button>}
      </div>
      <div className="fields">
        <label className="field">اسم المحل<input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} required /></label>
        <label className="field">النشاط
          <select value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="">{categories.length ? 'اختر النشاط' : 'لا توجد أنشطة بعد'}</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select></label>
        <label className="field full">عبارة الجاهزية<small>تظهر للعميل عند جاهزية طلبه. فارغة تعني «{catReady}»</small>
          <input value={ready} maxLength={40} placeholder={catReady} onChange={(e) => setReady(e.target.value)} /></label>
        <label className="field full">رسالة اكتمال الطلب<small>تصل العميل بعد الاستلام. فارغة تعني «نشكر لكم اختياركم {name || '…'}»</small>
          <textarea value={thanks} maxLength={120} rows={2} placeholder={`نشكر لكم اختياركم ${name}`} onChange={(e) => setThanks(e.target.value)} /></label>
      </div>
      <div className="actions">
        <button className="btn go" disabled={busy || !name.trim()} onClick={async () => {
          const data = logo === undefined ? { name, category, ready, thanks } : { name, category, ready, thanks, logo }
          if (await save('/api/shop/profile', data, 'تم حفظ هوية المحل.')) {
            onSaved({ ...profile, name: name.trim(), category: category || null, ready: ready.trim() || null, thanks: thanks.trim() || null,
              logo: logo === undefined ? profile.logo : logo ? Date.now() : 0 })
            setLogo(undefined)
          }
        }}>حفظ الهوية</button>
        {note && <p className="ok" role="status">{note}</p>}
      </div>
    </Section>
  )
}

function NumberingForm({ seq }: { seq: boolean }) {
  const [on, setOn] = useState(seq)
  const { note, busy, save } = useSave()
  return (
    <Section id="numbering" icon="list" tint="sky" title="رقم الطلب" lead={on ? 'متسلسل' : 'يدوي كل مرة'}>
      {[{ v: true, t: 'متسلسل', d: 'تكتب رقم أول فاتورة، وبعدها يظهر الرقم التالي جاهزًا. إن عدّلته يكمل مما كتبت.' },
        { v: false, t: 'يدوي كل مرة', d: 'تكتب رقم الطلب بنفسك مع كل طلب جديد.' }].map((o) => (
        <label key={o.t} className="check pick"><input type="radio" name="numbering" checked={on === o.v} disabled={busy} onChange={async () => {
          setOn(o.v)
          if (!(await save('/api/shop/numbering', { on: o.v }, o.v ? 'تم اختيار المتسلسل.' : 'تم اختيار اليدوي.'))) setOn(!o.v)
        }} /><span>{o.t}<small>{o.d}</small></span></label>
      ))}
      {note && <p className="ok" role="status">{note}</p>}
    </Section>
  )
}

function LoyaltyForm({ loyalty, branches, onSaved }: { loyalty: Loyalty; branches: Branch[]; onSaved: (l: Loyalty) => void }) {
  const [off, setOff] = useState(() => new Set(branches.filter((b) => b.loyalty_off).map((b) => b.id)))
  const [on, setOn] = useState(loyalty.on)
  const [goal, setGoal] = useState(String(loyalty.goal))
  const [reward, setReward] = useState(loyalty.reward)
  const [days, setDays] = useState(loyalty.days ? String(loyalty.days) : '')
  const { note, busy, save } = useSave()
  return (
    <Section id="loyalty" icon="gift" tint="amber" title="بطاقة الولاء" lead={on ? `مفعّلة: ${goal} طلبات` : 'متوقفة'}>
      <label className="check"><input type="checkbox" checked={on} onChange={(e) => setOn(e.target.checked)} />تفعيل الأختام</label>
      {on && <>
        <div className="fields">
          <label className="field">عدد الطلبات للمكافأة
            <input type="number" inputMode="numeric" min={1} max={20} value={goal} onChange={(e) => setGoal(e.target.value)} /></label>
          <label className="field">المدة بالأيام<small>فارغة تعني بلا حد</small>
            <input type="number" inputMode="numeric" min={1} max={365} value={days} placeholder="بلا حد" onChange={(e) => setDays(e.target.value)} /></label>
          <label className="field full">المكافأة
            <input value={reward} maxLength={60} placeholder={`الطلب ${Number(goal) + 1 || ''} مجاني`} onChange={(e) => setReward(e.target.value)} /></label>
        </div>
        {branches.length > 1 && (
          <fieldset className="branches">
            <legend>الفروع المشاركة</legend>
            {branches.map((b) => (
              <label key={b.id} className="check"><input type="checkbox" checked={!off.has(b.id)} onChange={(e) => {
                const next = new Set(off); if (e.target.checked) next.delete(b.id); else next.add(b.id); setOff(next)
              }} />{b.main ? `${b.name} (الرئيسي)` : b.name}</label>
            ))}
            <small>الأختام مشتركة بين الفروع المشاركة. الفرع غير المشارك لا يضيف أختامًا ولا يصرف المكافأة.</small>
          </fieldset>
        )}
        <p className="note">ما يراه العميل: بعد {goal || '…'} طلبات يحصل على «{reward || 'طلب مجاني'}»{days ? `، خلال ${days} يومًا` : ''}.</p>
      </>}
      <div className="actions">
        <button className="btn go" disabled={busy} onClick={async () => {
          const r = await save<{ loyalty: { on: boolean; goal?: number; reward?: string; days?: number | null } }>(
            '/api/shop/loyalty', { on, goal: Number(goal), reward, days, off: [...off] }, on ? 'تم حفظ بطاقة الولاء.' : 'تم إيقاف بطاقة الولاء.')
          if (r) onSaved(r.loyalty.on ? { on: true, goal: r.loyalty.goal!, reward: r.loyalty.reward!, days: r.loyalty.days ?? null } : { ...loyalty, on: false })
        }}>حفظ الولاء</button>
        {note && <p className="ok" role="status">{note}</p>}
      </div>
    </Section>
  )
}

function PlaceForm({ name, place, branchOnly, onSaved }: { name: string; place: Place; branchOnly: boolean; onSaved: (p: Place) => void }) {
  const [coords, setCoords] = useState<[number, number] | null>(place.lat == null ? null : [place.lat, place.lng!])
  const [link, setLink] = useState('')
  const [welcome, setWelcome] = useState(place.welcome ?? '')
  const { note, setNote, busy, save: post } = useSave()
  const save = async (data: object, done: string) => {
    const r = await post<{ place: Place }>('/api/shop/place', data, done)
    if (r) onSaved(r.place)
  }
  const here = () => {
    if (!navigator.geolocation) return setNote('المتصفح لا يدعم تحديد الموقع.')
    setNote('جارٍ تحديد الموقع…')
    navigator.geolocation.getCurrentPosition(
      (p) => { setCoords([p.coords.latitude, p.coords.longitude]); setNote(`تم تحديد الموقع (دقة ${Math.round(p.coords.accuracy)} م). اضغط «حفظ الموقع».`) },
      () => setNote('لم نتمكن من تحديد الموقع. اسمح للمتصفح بالوصول للموقع، أو الصق رابطًا من خرائط قوقل.'),
      { enableHighAccuracy: true, timeout: 15000 })
  }
  return (
    <Section id="place" icon="pin" tint="mint" open={branchOnly} title="الموقع" lead={place.lat == null ? 'لم يُحدَّد بعد' : 'محدَّد ✓'}>
      <p className="note">إذا اقترب صاحب البطاقة من المحل، تظهر بطاقته ورسالة الترحيب على شاشة قفل الآيفون.</p>
      <div className="fields">
        <div className="field">من هذا الجهاز<small>وأنت داخل المحل</small>
          <button type="button" className="btn quiet" onClick={here}><Icon name="pin" />موقعي الحالي</button></div>
        <label className="field">أو رابط خرائط قوقل<small>افتح المكان وانسخ الرابط من شريط العنوان</small>
          <input value={link} dir="ltr" placeholder="https://maps.google.com/…" onChange={(e) => {
            setLink(e.target.value)
            const c = parseCoords(e.target.value)
            if (c) { setCoords(c); setNote('تم أخذ الموقع من الرابط. اضغط «حفظ الموقع».') } else if (e.target.value) setNote('الرابط لا يحتوي إحداثيات.')
          }} /></label>
        <p className="full coords">{coords
          ? <a href={`https://maps.google.com/?q=${coords[0]},${coords[1]}`} target="_blank" rel="noreferrer">{coords[0].toFixed(5)}, {coords[1].toFixed(5)}</a>
          : <span className="note" dir="rtl">لم يُحدَّد الموقع بعد.</span>}</p>
        <label className="field full">رسالة الترحيب<small>فارغة تعني «أهلًا بك في {name} 👋»</small>
          <input value={welcome} maxLength={80} onChange={(e) => setWelcome(e.target.value)} placeholder={`أهلًا بك في ${name} 👋`} /></label>
      </div>
      <div className="actions">
        <button className="btn go" disabled={busy || !coords}
          onClick={() => save({ lat: coords![0], lng: coords![1], welcome }, 'تم حفظ الموقع.')}>حفظ الموقع</button>
        {place.lat != null && (
          <button className="btn stop" disabled={busy} onClick={async () => {
            if (!(await ask({ tone: 'warn', title: 'حذف موقع المحل؟', text: 'لن تظهر رسالة الترحيب للعملاء القريبين.', ok: 'حذف الموقع', cancel: 'تراجع' }))) return
            setCoords(null); void save({ lat: null, lng: null }, 'تم حذف الموقع.')
          }}>حذف الموقع</button>
        )}
        {note && <p className="ok" role="status">{note}</p>}
      </div>
    </Section>
  )
}
