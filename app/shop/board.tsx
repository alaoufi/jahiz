'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import QRCode from 'qrcode'
import type { BoardOrder } from '@/lib/store'
import { ApiError, api } from '../client'
import { ask } from '../dialog'
import { Icon, outside } from '../ui'
import { ShopTabs, logout } from './nav'

const UNDO_MS = 2500 // مهلة التراجع قبل إرسال التنبيه: قصيرة حتى لا يتأخر على العميل
const minutes = (s: number) => {
  const m = Math.max(0, Math.floor(s / 60))
  return m < 1 ? 'الآن' : m < 60 ? `منذ ${m} د` : `منذ ${Math.floor(m / 60)} س ${m % 60} د`
}

type Props = {
  shop: { late: number; goal: number; branch: string | null; located: boolean; profile: { id: string; name: string; logo: number } }
  initial: BoardOrder[]
  /** الرقم التالي المقترح عند تفعيل التسلسل الآلي، وإلا فارغ */
  next: string
  /** الترقيم تلقائي: قد تأتي طلبات من مسح العميل لشاشته، فلا يتباعد السؤال */
  auto: boolean
  /** الاشتراكات مفعّلة؟ والتنبيه يظهر قبل الانتهاء بأسبوع، ومع stop تتوقف إضافة الطلبات */
  subs: boolean; notice: { stop: boolean; text: string } | null
}
export default function Board({ shop, initial, next, auto, subs, notice }: Props) {
  const [orders, setOrders] = useState(initial)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [invoice, setInvoice] = useState(next)
  const [sheet, setSheet] = useState<string | null>(null)
  const [reg, setReg] = useState(false)
  const [regSvg, setRegSvg] = useState('')
  useEffect(() => { void QRCode.toString(`${location.origin}/me`, { type: 'svg', margin: 1, color: { dark: '#16302b' } }).then(setRegSvg) }, [])
  const [sending, setSending] = useState<ReadonlySet<string>>(new Set())
  const goal = shop.goal
  /** آخر رقم مقترح: يتقدم حين يأخذه عميل من الشاشة، ما لم يكن الكاشير كتب غيره */
  const hint = useRef(next)
  /** الطلبات المعروفة: طلب جديد لم ينشئه هذا الجهاز يُسمع له صوت قصير */
  const known = useRef(new Set(initial.map((o) => o.id)))
  const bell = useRef<AudioContext | null>(null)
  useEffect(() => {
    const unlock = () => { bell.current ??= new AudioContext(); void bell.current.resume() }
    addEventListener('pointerdown', unlock, { once: true })
    return () => removeEventListener('pointerdown', unlock)
  }, [])
  const show = useCallback((r: { orders: BoardOrder[]; next: string }, mine?: string) => {
    if (r.orders.some((o) => !known.current.has(o.id) && o.id !== mine) && bell.current) {
      const c = bell.current, t = c.currentTime, g = c.createGain(), s = c.createOscillator()
      g.gain.setValueAtTime(0.25, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.5)
      s.frequency.setValueAtTime(880, t); s.frequency.setValueAtTime(1320, t + 0.15)
      s.connect(g).connect(c.destination); s.start(t); s.stop(t + 0.5)
    }
    known.current = new Set(r.orders.map((o) => o.id))
    setOrders(r.orders)
    const was = hint.current
    hint.current = r.next
    setInvoice((v) => (v === was ? r.next : v))
  }, [])
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>())

  const run = useCallback(async (job: () => Promise<unknown>) => {
    try {
      const made = await job()
      show(await api<{ orders: BoardOrder[]; next: string }>('/api/shop/orders'), typeof made === 'string' ? made : undefined)
      setError('')
      return true
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) location.href = '/login'
      setError((e as Error).message)
      return false
    }
  }, [show])
  const busyBoard = orders.length > 0
  const act = useCallback((id: string, data: object, keepalive = false) =>
    api(`/api/shop/orders/${id}`, data, keepalive), [])

  useEffect(() => {
    const refresh = () => { if (!document.hidden) void run(async () => {}) }
    // كل شيء يفعله الكاشير يحدّث الشاشة فورًا. السؤال الدوري لما يأتي من العميل أو من جهاز آخر
    const poll = setInterval(refresh, busyBoard || auto ? 8000 : 30000)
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
  }, [run, act, busyBoard, auto])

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
    if (busy || !invoice.trim()) return
    if (notice?.stop) { await ask({ tone: 'warn', size: 'md', title: 'الخدمة متوقفة', text: notice.text, ok: 'حسنًا', cancel: null }); return }
    setBusy(true)
    let id = ''
    let after = ''
    if (await run(async () => { const r = await api<{ order: { id: string }; next: string }>('/api/shop/orders', { invoice }); id = r.order.id; after = r.next; return id })) { setSheet(id); hint.current = after; setInvoice(after) }
    setBusy(false)
  }

  const preparing = orders.filter((o) => o.status === 'preparing')
  const ready = orders.filter((o) => o.status === 'ready')
  // كلما زاد عدد الطلبات الحية صغرت البطاقات، ليظهر أكبر عدد ممكن دون تمرير
  const live = preparing.length + ready.length
  const density = live > 24 ? 'd3' : live > 10 ? 'd2' : live > 4 ? 'd1' : 'd0'
  const open = orders.find((o) => o.id === sheet)

  return (
    <main className="board">
      <header className="top">
        {!!shop.profile.logo && <img className="logo" src={`/api/logo/${shop.profile.id}?v=${shop.profile.logo}`} alt="" />}
        <h1>{shop.profile.name}{shop.branch && <small> · {shop.branch}</small>}</h1>
        <ShopTabs current="home" subs={subs} />
        <button onClick={logout}>خروج</button>
      </header>
      {error && <p className="offline" role="alert">{error}</p>}
      {notice && <a className={`subnote${notice.stop ? ' stop' : ''}`} href="/shop/subscription" role="status">{notice.text}</a>}
      <Locate located={shop.located} />
      <form className="compose" onSubmit={(e) => { e.preventDefault(); void create() }}>
        <input value={invoice} onChange={(e) => setInvoice(e.target.value)} maxLength={20} inputMode="text" dir="ltr" required
          placeholder="ادخل رقم الطلب" aria-label="رقم الطلب" />
        <button className="new-order" disabled={busy || !invoice.trim()}>
          <span className="plus" aria-hidden><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg></span>
          طلب جديد
        </button>
      </form>
      <a className="reg-btn" href="/shop/screen"><Icon name="list" />شاشة العميل</a>
      {live > 4 && <button className="reg-btn" onClick={() => setReg(true)}><Icon name="card" />رمز التسجيل</button>}
      <div className={`lanes ${density}`}>
        <details className="fold lane tint-amber" open>
          <summary>قيد التحضير <span className="count">{preparing.length}</span></summary>
          {!preparing.length && <p className="none">لا توجد طلبات. أدخل رقم الطلب ثم اضغط «طلب جديد».</p>}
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
        </details>
        <details className="fold lane tint-mint" open>
          <summary>جاهزة تنتظر العميل <span className="count">{ready.length}</span></summary>
          {!ready.length && <p className="none">اضغط رقم الطلب عند جاهزيته لينتقل هنا ويصل التنبيه للعميل. بعد التسليم ينتقل إلى الأرشيف.</p>}
          <div className="grid">
            {ready.map((o) => (
              <article key={o.id} className="ticket ready">
                <button className="main" onClick={() => run(() => act(o.id, { action: 'pickup' }))}
                  aria-label={`تم تسليم الطلب ${o.label}`}>
                  <span className={`num${o.label.length > 4 ? " long" : ""}`}>{o.label}</span>
                  <span className="wait">جاهز {minutes(o.ready_for ?? 0)}، اضغط عند التسليم</span>
                </button>
                <Foot o={o} goal={goal} onOpen={() => setSheet(o.id)} />
              </article>
            ))}
          </div>
        </details>
      </div>
      {/* رمز التسجيل: يظهر في الفراغ ما دامت الطلبات قليلة، وإلا يبقى زره أعلى الصفحة */}
      {live <= 4 && (
        <aside className="reg-card">
          <div className="qr" role="img" aria-label="رمز التسجيل" dangerouslySetInnerHTML={{ __html: regSvg }} />
          <div><b>رمز التسجيل</b><p>العميل الجديد يمسحه بكاميرا جواله مرة واحدة، فيحصل على رمزه الثابت.</p></div>
        </aside>
      )}
      {reg && (
        <dialog className="narrow" ref={(d) => { if (d && !d.open) d.showModal() }} onClose={() => setReg(false)}
          onClick={(e) => { if (outside(e)) (e.currentTarget as HTMLDialogElement).close() }} aria-label="رمز التسجيل">
          <div className="sheet">
            <p><b>رمز التسجيل</b></p>
            <div className="qr big" dangerouslySetInnerHTML={{ __html: regSvg }} />
            <p>العميل الجديد يمسحه بكاميرا جواله مرة واحدة، ويسجّل برقم جواله فيحصل على رمزه الثابت.</p>
            <button className="btn quiet" onClick={() => setReg(false)}>إخفاء</button>
          </div>
        </dialog>
      )}
      {open && (
        <Sheet key={open.id} o={open} goal={goal} onClose={() => setSheet(null)}
          act={(data) => { if (timers.current.has(open.id)) stopSending(open.id); return run(() => act(open.id, data)) }} />
      )}
    </main>
  )
}

function Foot({ o, goal, onOpen }: { o: BoardOrder; goal: number; onOpen: () => void }) {
  const reward = (o.stamps ?? 0) >= goal
  return (
    <div className="foot">
      <span className={o.linked ? 'on' : ''}>
        {reward ? 'له مكافأة' : o.alerts ? 'التنبيه مفعّل' : o.linked ? 'العميل يتابع' : 'لم يُمسح'}
      </span>
      <button onClick={onOpen} aria-label={o.linked ? `خيارات الطلب ${o.label}` : `مسح رمز العميل للطلب ${o.label}`}>{o.linked ? 'خيارات' : 'مسح'}</button>
    </div>
  )
}

/** العميل يمسح رمز الطلب، أو يقول رقم جواله إن سجّله من قبل، أو يمسح الكاشير رمزه الثابت */
function Sheet({ o, goal, onClose, act }: {
  o: BoardOrder; goal: number; onClose: () => void; act: (data: object) => Promise<boolean>
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const [svg, setSvg] = useState('')
  const [scan, setScan] = useState(false)
  const [showQr, setShowQr] = useState(true)
  const [phone, setPhone] = useState('')
  const [note, setNote] = useState('')
  // التركيز على النافذة لا على خانة الجوال، حتى لا تغطي لوحة المفاتيح الرمز
  useEffect(() => { ref.current?.showModal(); ref.current?.focus() }, [])
  useEffect(() => {
    // رمز الطلب: يمسحه العميل فتُفتح صفحة طلبه مباشرة ويُسأل «السماح»، بلا تسجيل
    QRCode.toString(`${location.origin}/o/${o.token}`, { type: 'svg', margin: 1, color: { dark: '#16302b' } }).then(setSvg)
  }, [o.token])
  const linkCard = useCallback(async (card: string) => {
    setScan(false)
    const ok = await act({ action: 'link', card })
    setNote(ok ? 'تم ربط العميل بالطلب ✓' : 'الرمز غير معروف. اطلب من العميل فتح «رمزي» في رِنّ.')
    // يعود الكاشير للطلبات فورًا
    if (ok) setTimeout(() => ref.current?.close(), 900)
  }, [act])

  return (
    <dialog className="narrow" tabIndex={-1} ref={ref} onClose={onClose} onClick={(e) => { if (outside(e)) ref.current?.close() }} aria-label={`الطلب ${o.label}`}>
      <div className="sheet">
        <div className="num" style={{ "--n": Math.max(4, o.label.length) } as React.CSSProperties}>{o.label}</div>
        {scan ? <><p><b>امسح رمز العميل من جواله.</b></p><Scanner onCode={linkCard} onError={(m) => { setScan(false); setNote(m) }} /></> : o.linked ? (
          <p>{o.alerts ? 'مربوط بجوال العميل، والتنبيه مفعّل.' : 'مربوط بجوال العميل. التنبيه يظهر له ما دامت الصفحة مفتوحة، فناده بالرقم أيضًا.'}
            {o.stamps !== null && ` الأختام: ${o.stamps} من ${goal}.`}</p>
        ) : showQr ? (
          <><p><b>العميل يمسح هذا الرمز بكاميرا جواله.</b> يُربط الطلب به مباشرة، ولا تحتاج مسح رمزه.</p><div className="qr" dangerouslySetInnerHTML={{ __html: svg }} /></>
        ) : <p><b>لم يُربط الطلب بعميل بعد.</b></p>}
        {note && <p role="status"><b>{note}</b></p>}
        {!!o.linked && (o.stamps ?? 0) >= goal && (
          <button className="btn go" onClick={() => act({ action: 'redeem' })}>صرف المكافأة ({goal} أختام)</button>
        )}
        {o.status === 'ready' && !!o.linked && (
          <button className="btn" onClick={async () => { if (await act({ action: 'remind' })) setNote('تم إرسال التذكير.') }}>تذكير العميل</button>
        )}
        {!o.linked && !scan && (
          <form className="by-phone" onSubmit={async (e) => {
            e.preventDefault()
            const ok = await act({ action: 'phone', phone })
            setNote(ok ? 'تم ربط العميل بالطلب ✓' : 'الرقم غير مسجل. اطلب من العميل مسح الرمز.')
            if (ok) setTimeout(() => ref.current?.close(), 900)
          }}>
            <input type="tel" inputMode="tel" dir="ltr" maxLength={16} placeholder="أو جوال العميل" aria-label="جوال العميل" value={phone} onChange={(e) => setPhone(e.target.value)} />
            <button className="btn go" disabled={phone.trim().length < 9}>ربط</button>
          </form>
        )}
        {!o.linked && !scan && <button className="btn quiet" onClick={() => setScan(true)}>مسح رمز العميل بالكاميرا</button>}
        {!o.linked && (scan || !showQr) && <button className="btn quiet" onClick={() => { setScan(false); setShowQr(true) }}>اعرض الرمز ليمسحه العميل</button>}
        <button className="btn quiet" onClick={() => ref.current?.close()}>إخفاء</button>
        <button className="btn stop" onClick={async () => {
          if ((await ask({ tone: 'danger', title: `إلغاء الطلب ${o.label}؟`, text: 'يختفي الطلب من الشاشة، ويرى العميل أنه أُلغي.', ok: 'إلغاء الطلب', cancel: 'تراجع' }))
            && (await act({ action: 'cancel' }))) onClose()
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


/** أول مرة: يُطلب تحديد موقع المحل أو الفرع من جهاز المحل نفسه، بضغطة واحدة */
function Locate({ located }: { located: boolean }) {
  const [state, setState] = useState<'ask' | 'busy' | 'done' | 'hidden'>(located ? 'hidden' : 'ask')
  const [note, setNote] = useState('')
  useEffect(() => { if (!located && sessionStorage.getItem('rinn-locate-later')) setState('hidden') }, [located])
  if (state === 'hidden') return null
  if (state === 'done') return <p className="locate" role="status">تم حفظ موقع المحل ✓</p>
  return (
    <div className="locate">
      <span>{note || 'حدّد موقع المحل الآن (وأنت داخله) ليظهر الترحيب للعملاء القريبين.'}</span>
      <span>
        <button className="btn go sm" disabled={state === 'busy'} onClick={() => {
          if (!navigator.geolocation) return setNote('المتصفح لا يدعم تحديد الموقع.')
          setState('busy')
          navigator.geolocation.getCurrentPosition(async (p) => {
            try { await api('/api/shop/place', { lat: p.coords.latitude, lng: p.coords.longitude }); setState('done') }
            catch (e) { setNote(e instanceof ApiError ? e.message : 'تعذّر الحفظ.'); setState('ask') }
          }, () => { setNote('اسمح للمتصفح بالوصول للموقع، أو حدده لاحقًا من «إدارة المحل».'); setState('ask') },
          { enableHighAccuracy: true, timeout: 15000 })
        }}>تحديد</button>
        <button className="btn quiet sm" onClick={() => { sessionStorage.setItem('rinn-locate-later', '1'); setState('hidden') }}>لاحقًا</button>
      </span>
    </div>
  )
}
