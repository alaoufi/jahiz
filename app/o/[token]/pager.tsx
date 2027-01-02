'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { CustomerView } from '@/lib/customer'
import { ApiError, api, iosSafari, subscribePush } from '../../client'
import { type Keeper, createKeeper } from '../../keeper'

const key = (b64: string) =>
  Uint8Array.from(atob(b64.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))

type Props = { token: string; initial: CustomerView; google: boolean; appleWallet: boolean; vapid: string; phone: string }
export default function Pager({ token, initial, google, appleWallet, vapid, phone }: Props) {
  const [o, setO] = useState(initial)
  const [offline, setOffline] = useState(false)
  const [armed, setArmed] = useState(false)
  const [note, setNote] = useState('')
  const [receiving, setReceiving] = useState(false)
  const [ringing, setRinging] = useState(false)
  const [closed, setClosed] = useState(false)
  const claimed = useRef(false)
  const asked = useRef(false)
  const [mobile, setMobile] = useState('')
  const [mobileNote, setMobileNote] = useState('')
  const [apple, setApple] = useState(true)
  const audio = useRef<AudioContext | null>(null)
  const heard = useRef(initial.status === 'ready' ? initial.reminds : -1)
  const [installable, setInstallable] = useState(false)
  const live = o.status === 'preparing' || o.status === 'ready'
  /** الآيفون في سفاري: انتظار بالصوت يبقي الصفحة حية والشاشة مقفلة */
  const [waiting, setWaiting] = useState<'no' | 'on' | 'cut'>('no')
  const [safari, setSafari] = useState(false)
  const keeper = useRef<Keeper | null>(null)
  /** داخل تطبيق الآيفون أو الـ App Clip: الإشعار من أبل مباشرة، فلا أزرار ولا خطوات متصفح */
  const [native, setNative] = useState<'no' | 'ask' | 'on' | 'denied'>('no')
  // بلا رقم بعد: الرمز من شاشة العميل ولم يكتمل أخذه (انقطع الاتصال)، فنعيد الأخذ لا السؤال
  const taken = useRef(!!initial.number)
  const poll = useCallback(() => (taken.current ? api<CustomerView>(`/api/o/${token}`) : api<CustomerView>(`/api/o/${token}/claim`, {}))
    .then((v) => { taken.current = true; setO(v); setOffline(false) }, () => setOffline(true)), [token])
  const waitBySound = async () => {
    keeper.current ??= createKeeper({ tick: () => void poll(), stopped: () => setWaiting('cut'), mute: () => setRinging(false) })
    keeper.current.label(`طلب ${o.number}: قيد التحضير`, o.shop)
    try { await keeper.current.wait(); setWaiting('on') } catch { setWaiting('cut') }
  }

  /** أعلى رنّة يسمح بها المتصفح: نغمات حادة في النطاق الذي تُبرزه سماعة الجوال (2–3 كيلوهرتز)،
   *  كل نغمة بموجتين مربعتين، عبر ضاغط يرفع الصوت لأقصاه دون تشويش، مع اهتزاز طويل */
  const chime = useCallback(() => {
    navigator.vibrate?.([700, 150, 700, 150, 700, 150, 1200])
    const ctx = audio.current
    if (!ctx) return
    void ctx.resume()
    const loud = ctx.createDynamicsCompressor()
    loud.threshold.value = -24; loud.knee.value = 0; loud.ratio.value = 20; loud.attack.value = 0.001; loud.release.value = 0.05
    loud.connect(ctx.destination)
    ;[0, 0.3, 0.6, 1.05, 1.35, 1.65].forEach((at, i) => {
      const f = [2093, 2637, 3136][i % 3], t = ctx.currentTime + at
      const gain = ctx.createGain()
      gain.gain.setValueAtTime(0.0001, t)
      gain.gain.exponentialRampToValueAtTime(1, t + 0.015)
      gain.gain.setValueAtTime(1, t + 0.22)
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.28)
      gain.connect(loud)
      for (const freq of [f, f / 2]) {
        const osc = ctx.createOscillator()
        osc.type = 'square'; osc.frequency.value = freq
        osc.connect(gain); osc.start(t); osc.stop(t + 0.3)
      }
    })
  }, [])

  // المتصفح لا يسمح بالصوت قبل أول لمسة: أي لمسة للصفحة تجهّز الصوت، لا زر «نبّهني» وحده
  useEffect(() => {
    const unlock = () => { audio.current ??= new AudioContext(); void audio.current.resume() }
    window.addEventListener('pointerdown', unlock, { once: true })
    return () => window.removeEventListener('pointerdown', unlock)
  }, [])

  /** يكرر الرنّة بلا فواصل تقريبًا حتى يوقفها العميل أو يستلم، وبحد أقصى دقيقتان */
  useEffect(() => {
    if (!ringing) return
    if (keeper.current) {
      const k = keeper.current
      k.label(`${o.readyText} ✅ طلب ${o.number}`, o.shop)
      void k.ring().then(() => setWaiting('on'), () => setWaiting('cut'))
      const stop = setTimeout(() => setRinging(false), 120_000)
      return () => { clearTimeout(stop); k.hush() }
    }
    chime()
    const t = setInterval(chime, 2100)
    const stop = setTimeout(() => setRinging(false), 120_000)
    return () => { clearInterval(t); clearTimeout(stop); navigator.vibrate?.(0) }
  }, [ringing, chime]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!live) { keeper.current?.end(); keeper.current = null; setWaiting('no') } }, [live])

  useEffect(() => {
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent)
    setApple(ios)
    // سفاري على آيفون يوفر التنبيهات فقط بعد إضافة الصفحة إلى الشاشة الرئيسية
    setSafari(iosSafari())
    const app = /RinnApp/.test(navigator.userAgent)
    setInstallable(ios && !app && !('PushManager' in window))
    if (app) setNative((v) => (v === 'no' ? 'ask' : v))
    // مرة واحدة فقط: طلبان متزامنان يُظهران الجوال نفسه كأنه ليس صاحب الطلب
    if (claimed.current) return
    claimed.current = true
    api<CustomerView>(`/api/o/${token}/claim`, {}).then((v) => { taken.current = true; setO(v) }, () => setOffline(true))
  }, [token])

  useEffect(() => {
    const on = () => setNative('on'), denied = () => setNative('denied')
    window.addEventListener('rinn-push', on); window.addEventListener('rinn-denied', denied)
    return () => { window.removeEventListener('rinn-push', on); window.removeEventListener('rinn-denied', denied) }
  }, [])
  // بعد ربط الطلب بهذا الجوال يعرف التطبيق الطلب، فتظهر بطاقته على شاشة القفل
  useEffect(() => {
    if (!o.mine) return
    const text = o.status === 'preparing' ? 'قيد التحضير' : o.status === 'ready' ? o.readyText : o.status === 'picked_up' ? 'تم الاستلام' : 'انتهى الطلب'
    ;(window as unknown as { webkit?: { messageHandlers?: { rinn?: { postMessage: (m: unknown) => void } } } })
      .webkit?.messageHandlers?.rinn?.postMessage({ token, number: o.number, shop: o.shop, status: o.status, text })
  }, [o.mine, o.status, o.number, o.shop, o.readyText, token])

  useEffect(() => {
    if (!o.install) return
    const link = document.createElement('link')
    link.rel = 'manifest'
    link.href = `/c/manifest?k=${o.install}`
    document.head.append(link)
    return () => link.remove()
  }, [o.install])

  useEffect(() => {
    if (!live) return
    // من فعّل التنبيه يوقظه الإشعار نفسه، فيكفي سؤال متباعد. وغيره يسأل كل 5 ثوانٍ وصفحته ظاهرة أو تنتظر بالصوت
    const t = setInterval(() => { if (!document.hidden || keeper.current) void poll() }, o.pushed ? 30000 : 5000)
    const seen = () => { if (!document.hidden) void poll() }
    document.addEventListener('visibilitychange', seen)
    // الإشعار يوقظ الصفحة فورًا بدل انتظار التحديث الدوري
    const woke = () => void poll()
    navigator.serviceWorker?.addEventListener('message', woke)
    return () => {
      clearInterval(t); document.removeEventListener('visibilitychange', seen)
      navigator.serviceWorker?.removeEventListener('message', woke)
    }
  }, [poll, live, o.pushed])

  useEffect(() => {
    if (o.status === 'ready' && o.reminds > heard.current) { heard.current = o.reminds; setRinging(true) }
    if (o.status !== 'ready') setRinging(false)
    document.title = o.status === 'ready' ? `✅ ${o.readyText}` : `طلب ${o.number}`
  }, [o.status, o.reminds, o.number, o.readyText])

  /** يُطلب «السماح» وحده فور فتح الصفحة، بلا زر. الزر يبقى لمن أغلق السؤال دون جواب */
  async function arm() {
    setArmed(true); setNote('')
    try {
      const sub = await subscribePush(vapid)
      if (sub) {
        await api(`/api/o/${token}/push`, sub)
        setO((v) => ({ ...v, pushed: true }))
        return
      }
      setNote('Notification' in window && Notification.permission === 'denied'
        ? 'الإشعارات مرفوضة لهذا الموقع. أبقِ الصفحة مفتوحة لترى حالة طلبك.' : 'اضغط الزر ثم «سماح» ليصلك التنبيه بعد إغلاق الصفحة.')
    } catch (e) {
      const why = e instanceof ApiError ? e.message : `${(e as Error).name}: ${(e as Error).message}`.slice(0, 120)
      setNote(`تعذّر تفعيل التنبيه. السبب: ${why}`)
    }
    setArmed(false)
  }
  useEffect(() => {
    if (asked.current || !o.mine || o.pushed || o.status !== 'preparing' || iosSafari()) return
    if (!('Notification' in window) || Notification.permission === 'denied') return
    asked.current = true
    void arm()
  }, [o.mine, o.pushed, o.status]) // eslint-disable-line react-hooks/exhaustive-deps

  const title = {
    preparing: 'قيد التحضير', ready: o.readyText, picked_up: 'تم الاستلام، بالعافية',
    cancelled: 'أُلغي هذا الطلب', expired: 'انتهى هذا الطلب',
  }[o.status]

  // بعد الاستلام: تسلسل واحد واضح. الشكر أولًا، ثم رقم الطلب مختصرًا، ثم التقييم، ثم الأختام، ثم زر الإنهاء
  if (o.status === 'picked_up') {
    if (closed) {
      return (
        <main className="pager done bye">
          <span className="thanks-badge static" aria-hidden>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5" /></svg>
          </span>
          <h1>شكرًا لك</h1>
          <p>انتهى طلبك رقم {o.number} من {o.shop}. يمكنك إغلاق هذه الصفحة.</p>
          <button className="btn quiet" onClick={() => setClosed(false)}>عرض الطلب</button>
        {o.mine && <a className="mycode" href="/me">رمزي الثابت لكل المحلات</a>}
      <footer className="by">
          <span>مقدم الخدمة <b>رِنّ RINN</b></span>
          {phone && <a href={`tel:${phone}`}>لطلب الخدمة تواصل <bdi dir="ltr">{phone}</bdi></a>}
        </footer>
        </main>
      )
    }
    return (
      <main className="pager done">
        <p className="who">{o.logo && <img className="brand" src={o.logo} alt="" />}{o.shop}</p>
        <div className="panel flow">
          <div className="thanks" role="status">
            <span className="thanks-badge" aria-hidden>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M19 14c1.5-1.5 3-3.2 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.8 0-3 .5-4.5 2-1.5-1.5-2.7-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4 3 5.5l7 7z" />
              </svg>
            </span>
            <p>{o.thanks}</p>
            <small className="receipt">طلب رقم <b>{o.number}</b>، تم الاستلام ✓</small>
          </div>
          {o.mine && <Rate token={token} rated={o.rated} onDone={setO} />}
          {o.mine && o.stamps !== null && (
            <div className="loyal">
              <ul className="stamps" aria-label={`${o.stamps} من ${o.goal} أختام`}>
                {Array.from({ length: o.goal }, (_, i) => <li key={i} className={i < o.stamps! ? 'full' : ''} />)}
              </ul>
              <p className="hint">{o.stamps >= o.goal ? `اكتملت أختامك 🎉 مكافأتك: ${o.reward}، اطلبها من الكاشير.`
                : `أختامك ${o.stamps} من ${o.goal}، والمكافأة: ${o.reward}${o.days ? ` (خلال ${o.days} يومًا)` : ''}.`}</p>
            </div>
          )}
          <button className="btn finish" onClick={() => { setClosed(true); window.close() }}>تم</button>
        </div>
        {o.mine && <a className="mycode" href="/me">رمزي الثابت لكل المحلات</a>}
      <footer className="by">
          <span>مقدم الخدمة <b>رِنّ RINN</b></span>
          {phone && <a href={`tel:${phone}`}>لطلب الخدمة تواصل <bdi dir="ltr">{phone}</bdi></a>}
        </footer>
      </main>
    )
  }

  return (
    <main className={`pager ${o.status === 'ready' ? 'ready' : live ? '' : 'done'}`}>
      <p className="who">{o.logo && <img className="brand" src={o.logo} alt="" />}{o.shop}</p>
      <div className="stub-wrap">
        <div className="stub" aria-live="assertive">
          <div className="face">
            <p>رقم طلبك</p>
            <div className="big" style={{ "--n": Math.max(3, o.number.length) } as React.CSSProperties}>{o.number || '…'}</div>
          </div>
          <div className="state"><h1>{title}</h1></div>
        </div>
      </div>
      {o.status === 'ready' && <p className="sub">تفضل بالاستلام من الكاونتر</p>}
      {ringing && <button className="btn quiet mute" onClick={() => setRinging(false)}>إيقاف الصوت</button>}
      {o.status === 'ready' && o.mine && (
        <button className="btn received" disabled={receiving} onClick={async () => {
          setReceiving(true)
          try { setO(await api<CustomerView>(`/api/o/${token}/received`, {})) } catch { setOffline(true) }
          setReceiving(false)
        }}>استلمت طلبي</button>
      )}
      <div className="panel">
        {offline && live && <p role="alert"><b>انقطع الاتصال، نحاول من جديد.</b></p>}
        {safari && o.status === 'preparing' && waiting !== 'on' && <>
          {waiting === 'cut' && <p className="warn">توقف الانتظار (مكالمة أو صوت من تطبيق آخر). اضغط لتكمل.</p>}
          <button className="btn go" onClick={waitBySound}>نبّهني والجوال مقفل</button>
        </>}
        {safari && o.status === 'preparing' && waiting === 'on' && (
          <p role="status"><b>ننتظر طلبك ✓</b> أقفل الجوال وسيرنّ عند الجاهزية. ارفع الصوت، ولا تغلق سفاري نهائيًا، ولا تشغّل صوتًا من تطبيق آخر.</p>
        )}
        {native !== 'no' && o.status === 'preparing' && o.mine && (native === 'on'
          ? <p className="big-note ok" role="status"><b>تم ✓</b> أغلق كل شيء، وننبّهك عند جاهزية طلبك.</p>
          : native === 'ask' ? <p className="big-note" role="status">اضغط <b>«السماح»</b></p>
            : <p role="status">الإشعارات مرفوضة. فعّلها من إعدادات الآيفون ثم «رِنّ»، أو أبقِ هذه الصفحة مفتوحة.</p>)}
        {!safari && o.status === 'preparing' && armed && !o.pushed && <p className="big-note" role="status">اضغط <b>«سماح»</b></p>}
        {!safari && native === 'no' && o.mine && o.status === 'preparing' && !armed && !o.pushed && <button className="btn go" onClick={arm}>نبّهني عند الجاهزية</button>}
        {o.status === 'preparing' && note && <p role="status">{note}</p>}
        {o.status === 'preparing' && o.pushed && !note && <p className="big-note ok" role="status"><b>تم ✓</b> أغلق كل شيء، وننبّهك عند جاهزية طلبك.</p>}
        {o.mine && live && !o.known && (o.pushed || waiting === 'on' || native === 'on') && (
          <form className="once" onSubmit={async (e) => {
            e.preventDefault()
            try { await api('/api/me', { phone: mobile }); setO((v) => ({ ...v, known: true })); setMobileNote('') }
            catch (err) { setMobileNote((err as Error).message) }
          }}>
            <label htmlFor="mobile"><b>لا تمسح مرة ثانية في أي محل</b><small>اختياري: اكتب جوالك، وفي المرة القادمة قل رقمك للكاشير فقط.</small></label>
            <span><input id="mobile" type="tel" inputMode="tel" dir="ltr" autoComplete="tel" maxLength={16} placeholder="05xxxxxxxx" value={mobile} onChange={(e) => setMobile(e.target.value)} />
              <button className="btn go" disabled={mobile.trim().length < 9}>حفظ</button></span>
            {mobileNote && <small role="alert">{mobileNote}</small>}
            <small>بالحفظ توافق على <a href="/privacy">سياسة الخصوصية</a>.</small>
          </form>
        )}
        {o.status === 'preparing' && o.mine && installable && !safari && !o.pushed && (
          <details className="install">
            <summary>تنبيه والشاشة مقفلة على آيفون</summary>
            <ol>
              <li>اضغط زر المشاركة في سفاري.</li>
              <li>اختر «إضافة إلى الشاشة الرئيسية».</li>
              <li>افتح «رِنّ» من الشاشة الرئيسية واضغط «نبّهني».</li>
            </ol>
            <p>تفعلها مرة واحدة لهذا المحل، وتصلك تنبيهات كل طلباتك القادمة.</p>
          </details>
        )}
        {o.mine && o.stamps !== null && <>
          <ul className="stamps" aria-label={`${o.stamps} من ${o.goal} أختام`}>
            {Array.from({ length: o.goal }, (_, i) => <li key={i} className={i < o.stamps! ? 'full' : ''} />)}
          </ul>
          <p className="hint">{o.stamps >= o.goal ? `اكتملت أختامك 🎉 مكافأتك: ${o.reward}، اطلبها من الكاشير.`
            : `أختامك ${o.stamps} من ${o.goal}، والمكافأة: ${o.reward}${o.days ? ` (خلال ${o.days} يومًا)` : ''}.`}</p>
        </>}
        {live && !o.mine && o.number && <p className="hint">هذا الطلب مربوط بجوال آخر. إن كنت عند الكاشير فامسح الرمز الظاهر الآن على الشاشة.</p>}
      </div>
      {o.mine && <a className="mycode" href="/me">رمزي الثابت لكل المحلات</a>}
      <footer className="by">
        <span>مقدم الخدمة <b>رِنّ RINN</b></span>
        {phone && <a href={`tel:${phone}`}>لطلب الخدمة تواصل <bdi dir="ltr">{phone}</bdi></a>}
      </footer>
    </main>
  )
}

/** تقييم اختياري بعد الاستلام: نجوم وملاحظة قصيرة، مرة واحدة لكل طلب */
function Rate({ token, rated, onDone }: { token: string; rated: number | null; onDone: (v: CustomerView) => void }) {
  const [stars, setStars] = useState(0)
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  if (rated) return <p className="rated" role="status">شكرًا لتقييمك {'★'.repeat(rated)}</p>
  const send = async () => {
    setBusy(true); setError('')
    try { onDone(await api<CustomerView>(`/api/o/${token}/rate`, { stars, note })) }
    catch (e) { setError(e instanceof ApiError ? e.message : 'تعذّر الإرسال، حاول مرة أخرى.') }
    setBusy(false)
  }
  return (
    <div className="rate">
      <p>كيف كانت تجربتك؟ <small>(اختياري)</small></p>
      <div className="stars" role="radiogroup" aria-label="التقييم">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" role="radio" aria-checked={stars === n} aria-label={`${n} من 5`}
            className={n <= stars ? 'on' : ''} onClick={() => setStars(n)}>★</button>
        ))}
      </div>
      {stars > 0 && <>
        <textarea value={note} maxLength={200} rows={2} onChange={(e) => setNote(e.target.value)}
          placeholder="ملاحظة للمحل (اختياري)" aria-label="ملاحظة للمحل" />
        <button className="btn go" disabled={busy} onClick={send}>إرسال التقييم</button>
      </>}
      {error && <p role="alert">{error}</p>}
    </div>
  )
}
