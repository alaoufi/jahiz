'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import QRCode from 'qrcode'
import type { BoardOrder } from '@/lib/store'
import { ApiError, api } from '../client'

const UNDO_MS = 4000
const minutes = (s: number) => {
  const m = Math.max(0, Math.floor(s / 60))
  return m < 1 ? 'الآن' : m < 60 ? `منذ ${m} د` : `منذ ${Math.floor(m / 60)} س ${m % 60} د`
}

type Place = { lat: number | null; lng: number | null; welcome: string | null }
type Loyalty = { on: boolean; goal: number; reward: string; days: number | null }
type Profile = { id: string; name: string; category: string | null; logo: number; ready: string | null } // logo: 0 بلا شعار، وإلا رقم يتغير مع كل تحديث
type Props = {
  shop: { late: number; place: Place; loyalty: Loyalty; profile: Profile }
  categories: { id: string; name: string; ready_text: string | null }[]; initial: BoardOrder[]
}
export default function Board({ shop: initialShop, categories, initial }: Props) {
  const [shop, setShop] = useState(initialShop)
  const [orders, setOrders] = useState(initial)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [invoice, setInvoice] = useState('')
  const [sheet, setSheet] = useState<string | null>(null)
  const [sending, setSending] = useState<ReadonlySet<string>>(new Set())
  const [settings, setSettings] = useState(false)
  const goal = shop.loyalty.goal
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>())

  const run = useCallback(async (job: () => Promise<unknown>) => {
    try {
      await job()
      setOrders((await api<{ orders: BoardOrder[] }>('/api/shop/orders')).orders)
      setError('')
      return true
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) location.href = '/login'
      setError((e as Error).message)
      return false
    }
  }, [])
  const act = useCallback((id: string, data: object, keepalive = false) =>
    api(`/api/shop/orders/${id}`, data, keepalive), [])

  useEffect(() => {
    const refresh = () => { if (!document.hidden) void run(async () => {}) }
    const poll = setInterval(refresh, 4000)
    // إذا أُغلقت الشاشة أثناء مهلة التراجع، نرسل التنبيه فورًا بدل أن يضيع
    const flush = () => {
      for (const [id, t] of timers.current) { clearTimeout(t); void act(id, { action: 'ready' }, true).catch(() => {}) }
      timers.current.clear()
      setSending(new Set())
    }
    const visibility = () => (document.hidden ? flush() : refresh())
    addEventListener('pagehide', flush)
    document.addEventListener('visibilitychange', visibility)
    return () => {
      clearInterval(poll)
      removeEventListener('pagehide', flush)
      document.removeEventListener('visibilitychange', visibility)
    }
  }, [run, act])

  const stopSending = (id: string) => {
    clearTimeout(timers.current.get(id))
    timers.current.delete(id)
    setSending(new Set(timers.current.keys()))
  }
  const toggleReady = (id: string) => {
    if (timers.current.has(id)) return stopSending(id)
    timers.current.set(id, setTimeout(async () => {
      timers.current.delete(id)
      await run(() => act(id, { action: 'ready' }))
      setSending(new Set(timers.current.keys()))
    }, UNDO_MS))
    setSending(new Set(timers.current.keys()))
  }
  const create = async () => {
    setBusy(true)
    let id = ''
    if (await run(async () => { id = (await api('/api/shop/orders', { invoice })).order.id })) { setSheet(id); setInvoice('') }
    setBusy(false)
  }

  const preparing = orders.filter((o) => o.status === 'preparing')
  const ready = orders.filter((o) => o.status === 'ready')
  const done = orders.filter((o) => o.status === 'picked_up')
  const open = orders.find((o) => o.id === sheet)

  return (
    <main className="board">
      <header className="top">
        {shop.profile.logo && <img className="logo" src={`/api/logo/${shop.profile.id}?v=${shop.profile.logo}`} alt="" />}
        <h1>{shop.profile.name}</h1>
        <button onClick={() => setSettings(true)}>الإعدادات</button>
        <button onClick={async () => { await api('/api/logout', {}).catch(() => {}); location.href = '/login' }}>خروج</button>
      </header>
      {error && <p className="offline" role="alert">{error}</p>}
      <div className="lanes">
        <section>
          <h2>تنتظر التسليم <span>{preparing.length}</span></h2>
          {!preparing.length && <p className="none">لا توجد طلبات. اضغط «طلب جديد» ليظهر الرقم والرمز.</p>}
          <div className="grid">
            {preparing.map((o) => {
              const going = sending.has(o.id)
              return (
                <article key={o.id} className={`ticket ${going ? 'sending' : o.waited >= shop.late * 60 ? 'late' : ''}`}>
                  <button className="main" onClick={() => toggleReady(o.id)}
                    aria-label={going ? `تراجع عن الطلب ${o.label}` : `الطلب ${o.label} جاهز`}>
                    <span className={`num${o.label.length > 4 ? " long" : ""}`}>{o.label}</span>
                    <span className="wait">{going ? 'اضغط للتراجع' : minutes(o.waited)}</span>
                  </button>
                  <Foot o={o} goal={goal} onOpen={() => setSheet(o.id)} />
                </article>
              )
            })}
          </div>
        </section>
        <section>
          <h2>تنتظر الاستلام <span>{ready.length}</span></h2>
          {!ready.length && <p className="none">اضغط رقم الطلب عند جاهزيته لينتقل هنا ويصل التنبيه للعميل.</p>}
          <div className="grid">
            {ready.map((o) => (
              <article key={o.id} className="ticket ready">
                <button className="main" onClick={() => run(() => act(o.id, { action: 'pickup' }))}
                  aria-label={`تم استلام الطلب ${o.label}`}>
                  <span className={`num${o.label.length > 4 ? " long" : ""}`}>{o.label}</span>
                  <span className="wait">جاهز {minutes(o.ready_for ?? 0)}، اضغط عند الاستلام</span>
                </button>
                <Foot o={o} goal={goal} onOpen={() => setSheet(o.id)} />
              </article>
            ))}
          </div>
        </section>
        <section>
          <h2>تم تسليمها اليوم <span>{done.length}</span></h2>
          {!done.length && <p className="none">بعد ضغط الطلب الجاهز عند استلامه، يظهر هنا بعلامة «تم الاستلام».</p>}
          <div className="grid">
            {done.map((o) => (
              <article key={o.id} className="ticket done" aria-label={`الطلب ${o.label} تم استلامه`}>
                <div className="main">
                  <span className={`num${o.label.length > 4 ? " long" : ""}`}>{o.label}</span>
                  <span className="wait">✓ تم الاستلام {minutes(o.picked_for ?? 0)}{o.stars ? ` · ${'★'.repeat(o.stars)}` : ''}</span>
                </div>
              </article>
            ))}
          </div>
        </section>
      </div>
      <form className="dock" onSubmit={(e) => { e.preventDefault(); void create() }}>
        <input value={invoice} onChange={(e) => setInvoice(e.target.value)} maxLength={20} inputMode="text" dir="ltr"
          placeholder="رقم الفاتورة (اختياري)" aria-label="رقم الفاتورة، اتركه فارغًا للرقم الآلي" />
        <button className="btn go" disabled={busy}>طلب جديد</button>
      </form>
      {open && (
        <Sheet key={open.id} o={open} goal={goal} onClose={() => setSheet(null)}
          act={(data) => { if (timers.current.has(open.id)) stopSending(open.id); return run(() => act(open.id, data)) }} />
      )}
      {settings && <Settings shop={shop} categories={categories} onSaved={setShop} onClose={() => setSettings(false)} />}
    </main>
  )
}

function Foot({ o, goal, onOpen }: { o: BoardOrder; goal: number; onOpen: () => void }) {
  const reward = (o.stamps ?? 0) >= goal
  return (
    <div className="foot">
      <span className={o.linked ? 'on' : ''}>
        {reward ? 'له مكافأة' : o.alerts ? 'التنبيه مفعّل' : o.linked ? 'الصفحة فقط' : 'غير مربوط'}
      </span>
      <button onClick={onOpen} aria-label={`خيارات الطلب ${o.label}`}>خيارات</button>
    </div>
  )
}

function Sheet({ o, goal, onClose, act }: {
  o: BoardOrder; goal: number; onClose: () => void; act: (data: object) => Promise<boolean>
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const [svg, setSvg] = useState('')
  const [scan, setScan] = useState(false)
  const [note, setNote] = useState('')
  useEffect(() => { ref.current?.showModal() }, [])
  useEffect(() => {
    QRCode.toString(`${location.origin}/o/${o.token}`, { type: 'svg', margin: 1, color: { dark: '#16302b' } }).then(setSvg)
  }, [o.token])
  const linkCard = useCallback(async (card: string) => {
    setScan(false)
    setNote((await act({ action: 'link', card })) ? 'تم ربط البطاقة بالطلب.' : 'هذه البطاقة ليست من بطاقات المحل.')
  }, [act])

  return (
    <dialog ref={ref} onClose={onClose} aria-label={`الطلب ${o.label}`}>
      <div className="sheet">
        <div className="num" style={{ "--n": Math.max(4, o.label.length) } as React.CSSProperties}>{o.label}</div>
        {scan ? <Scanner onCode={linkCard} onError={(m) => { setScan(false); setNote(m) }} /> : o.linked ? (
          <p>{o.alerts ? 'مربوط بجوال العميل، والتنبيه مفعّل.' : 'مربوط بجوال العميل. التنبيه يظهر له ما دامت الصفحة مفتوحة، فناده بالرقم أيضًا.'}
            {o.stamps !== null && ` الأختام: ${o.stamps} من ${goal}.`}</p>
        ) : (
          <><div className="qr" dangerouslySetInnerHTML={{ __html: svg }} /><p>اطلب من العميل مسح الرمز بكاميرا جواله.</p></>
        )}
        {note && <p role="status"><b>{note}</b></p>}
        {!!o.linked && (o.stamps ?? 0) >= goal && (
          <button className="btn go" onClick={() => act({ action: 'redeem' })}>صرف المكافأة ({goal} أختام)</button>
        )}
        {o.status === 'ready' && !!o.linked && (
          <button className="btn" onClick={async () => { if (await act({ action: 'remind' })) setNote('تم إرسال التذكير.') }}>تذكير العميل</button>
        )}
        {!o.linked && !scan && <button className="btn quiet" onClick={() => setScan(true)}>مسح بطاقة العميل</button>}
        <button className="btn quiet" onClick={() => ref.current?.close()}>إغلاق</button>
        <button className="btn stop" onClick={async () => {
          if (confirm(`إلغاء الطلب ${o.label}؟`) && (await act({ action: 'cancel' }))) onClose()
        }}>إلغاء الطلب</button>
      </div>
    </dialog>
  )
}

function Scanner({ onCode, onError }: { onCode: (code: string) => void; onError: (message: string) => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const handlers = useRef({ onCode, onError })
  handlers.current = { onCode, onError }
  useEffect(() => {
    let stop = () => {}
    let gone = false
    void import('qr-scanner').then(async ({ default: QrScanner }) => {
      if (gone || !video.current) return
      const s = new QrScanner(video.current, (r) => { s.stop(); handlers.current.onCode(r.data) }, { returnDetailedScanResult: true })
      stop = () => s.destroy()
      await s.start()
    }).catch(() => { if (!gone) handlers.current.onError('تعذر فتح الكاميرا. اسمح للمتصفح باستخدامها.') })
    return () => { gone = true; stop() }
  }, [])
  return <video ref={video} muted playsInline />
}

/** يقرأ الإحداثيات من رابط خرائط قوقل (@24.7,46.6 أو q=24.7,46.6) أو من نص «24.7, 46.6» */
export function parseCoords(text: string): [number, number] | null {
  const t = decodeURIComponent(text.trim())
  const m = t.match(/@(-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)/) ?? t.match(/!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/)
    ?? t.match(/(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)/)
  if (!m) return null
  const lat = Number(m[1]), lng = Number(m[2])
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? [lat, lng] : null
}

/** نافذة الإعدادات: بيانات المحل، وبطاقة الولاء، والموقع */
function Settings({ shop, categories, onSaved, onClose }: {
  shop: Props['shop']; categories: Props['categories']; onSaved: (s: Props['shop']) => void; onClose: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { ref.current?.showModal() }, [])
  return (
    <dialog ref={ref} onClose={onClose} aria-label="إعدادات المحل">
      <div className="sheet place">
        <ProfileForm profile={shop.profile} categories={categories} onSaved={(profile) => onSaved({ ...shop, profile })} />
        <LoyaltyForm loyalty={shop.loyalty} onSaved={(loyalty) => onSaved({ ...shop, loyalty })} />
        <PlaceForm name={shop.profile.name} place={shop.place} onSaved={(place) => onSaved({ ...shop, place })} />
        <button className="btn quiet" onClick={() => ref.current?.close()}>إغلاق</button>
      </div>
    </dialog>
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
  profile: Profile; categories: Props['categories']; onSaved: (p: Profile) => void
}) {
  const [name, setName] = useState(profile.name)
  const [category, setCategory] = useState(profile.category ?? '')
  const [ready, setReady] = useState(profile.ready ?? '')
  const catReady = categories.find((c) => c.id === category)?.ready_text ?? 'طلبك جاهز'
  const [logo, setLogo] = useState<string | null | undefined>(undefined) // undefined: بلا تغيير
  const { note, setNote, busy, save } = useSave()
  const preview = logo ?? (logo === undefined && profile.logo ? `/api/logo/${profile.id}?v=${profile.logo}` : null)
  return (
    <section className="set">
      <h2>المحل</h2>
      <div className="logo-pick">
        {preview ? <img src={preview} alt="شعار المحل" /> : <span aria-hidden>🏪</span>}
        <label className="btn quiet">{preview ? 'تغيير الشعار' : 'إضافة شعار'}
          <input type="file" accept="image/*" hidden onChange={async (e) => {
            const f = e.target.files?.[0]
            if (f) try { setLogo(await squareLogo(f)) } catch { setNote('تعذّر قراءة الصورة.') }
          }} /></label>
        {preview && <button className="btn quiet" onClick={() => setLogo(null)}>حذف</button>}
      </div>
      <input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} aria-label="اسم المحل" placeholder="اسم المحل" />
      <select value={category} onChange={(e) => setCategory(e.target.value)} aria-label="نشاط المحل">
        <option value="">{categories.length ? 'اختر النشاط' : 'لا توجد أنشطة بعد'}</option>
        {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
      </select>
      <label>عبارة الجاهزية<small>تظهر للعميل عند الجاهزية، مثل «تفضل، جاء دورك»</small>
        <input value={ready} maxLength={40} placeholder={catReady} onChange={(e) => setReady(e.target.value)} /></label>
      {note && <p role="status"><b>{note}</b></p>}
      <button className="btn go" disabled={busy || !name.trim()} onClick={async () => {
        const data = logo === undefined ? { name, category, ready } : { name, category, ready, logo }
        if (await save('/api/shop/profile', data, 'تم الحفظ.')) {
          onSaved({ ...profile, name: name.trim(), category: category || null, ready: ready.trim() || null, logo: logo === undefined ? profile.logo : logo ? Date.now() : 0 })
          setLogo(undefined)
        }
      }}>حفظ</button>
    </section>
  )
}

function LoyaltyForm({ loyalty, onSaved }: { loyalty: Loyalty; onSaved: (l: Loyalty) => void }) {
  const [on, setOn] = useState(loyalty.on)
  const [goal, setGoal] = useState(String(loyalty.goal))
  const [reward, setReward] = useState(loyalty.reward)
  const [days, setDays] = useState(loyalty.days ? String(loyalty.days) : '')
  const { note, busy, save } = useSave()
  return (
    <section className="set">
      <h2>بطاقة الولاء</h2>
      <label className="switch"><input type="checkbox" checked={on} onChange={(e) => setOn(e.target.checked)} /> تفعيل الأختام</label>
      {on && <>
        <label>عدد الطلبات<input type="number" inputMode="numeric" min={1} max={20} value={goal} onChange={(e) => setGoal(e.target.value)} /></label>
        <label>المكافأة<input value={reward} maxLength={60} placeholder={`الطلب ${Number(goal) + 1 || ''} مجاني`} onChange={(e) => setReward(e.target.value)} /></label>
        <label>خلال (أيام)<input type="number" inputMode="numeric" min={1} max={365} value={days} placeholder="بلا حد" onChange={(e) => setDays(e.target.value)} /></label>
        <p>مثال: بعد {goal || '…'} طلبات يحصل العميل على «{reward || 'طلب مجاني'}»{days ? ` خلال ${days} يومًا` : ''}.</p>
      </>}
      {note && <p role="status"><b>{note}</b></p>}
      <button className="btn go" disabled={busy} onClick={async () => {
        const r = await save<{ loyalty: { on: boolean; goal?: number; reward?: string; days?: number | null } }>(
          '/api/shop/loyalty', { on, goal: Number(goal), reward, days }, on ? 'تم تفعيل بطاقة الولاء.' : 'تم إيقاف بطاقة الولاء.')
        if (r) onSaved(r.loyalty.on ? { on: true, goal: r.loyalty.goal!, reward: r.loyalty.reward!, days: r.loyalty.days ?? null } : { ...loyalty, on: false })
      }}>حفظ</button>
    </section>
  )
}

function PlaceForm({ name, place, onSaved }: {
  name: string; place: Place; onSaved: (p: Place) => void
}) {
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
      (p) => { setCoords([p.coords.latitude, p.coords.longitude]); setNote(`تم تحديد الموقع (دقة ${Math.round(p.coords.accuracy)} م).`) },
      () => setNote('لم نتمكن من تحديد الموقع. اسمح للمتصفح بالوصول للموقع، أو الصق رابطًا من خرائط قوقل.'),
      { enableHighAccuracy: true, timeout: 15000 })
  }

  return (
    <section className="set">
      <h2>موقع المحل</h2>
      <p>إذا اقترب صاحب البطاقة من المحل، تظهر بطاقته ورسالة الترحيب على شاشة قفل الآيفون.</p>
      <button className="btn" onClick={here}>📍 موقعي الحالي (وأنا داخل المحل)</button>
      <input value={link} dir="ltr" placeholder="أو الصق رابط خرائط قوقل" aria-label="رابط الموقع من خرائط قوقل"
        onChange={(e) => {
          setLink(e.target.value)
          const c = parseCoords(e.target.value)
          if (c) { setCoords(c); setNote('تم أخذ الموقع من الرابط.') } else if (e.target.value) setNote('الرابط لا يحتوي إحداثيات. افتح المكان في الخرائط وانسخ الرابط من شريط العنوان.')
        }} />
      {coords && <p dir="ltr"><a href={`https://maps.google.com/?q=${coords[0]},${coords[1]}`} target="_blank" rel="noreferrer">
        {coords[0].toFixed(5)}, {coords[1].toFixed(5)}</a></p>}
      <input value={welcome} maxLength={80} onChange={(e) => setWelcome(e.target.value)}
        placeholder={`أهلًا بك في ${name} 👋`} aria-label="رسالة الترحيب" />
      {note && <p role="status"><b>{note}</b></p>}
      <button className="btn go" disabled={busy || !coords}
        onClick={() => save({ lat: coords![0], lng: coords![1], welcome }, 'تم الحفظ. تصل البطاقات عند تحديثها التالي.')}>حفظ</button>
      {place.lat != null && (
        <button className="btn stop" disabled={busy} onClick={() => { setCoords(null); void save({ lat: null, lng: null }, 'تم حذف الموقع.') }}>حذف الموقع</button>
      )}
    </section>
  )
}
