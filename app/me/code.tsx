'use client'
import QRCode from 'qrcode'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { Delivery } from '@/lib/delivery'
import { ApiError, api, subscribePush } from '../client'

/** نتيجة آخر إرسال بكلمات مفهومة: هل قبله المزود؟ إن قبله ولم يظهر فالمانع في الجوال */
function report(d: Delivery) {
  const ok = (r: number | string) => r === 200 || r === 201
  const web = !d.web.length ? 'غير مفعّل' : d.web.some(ok) ? 'قُبل ✓' : `رُفض (${d.web.join('، ')})`
  const wallet = d.wallet === null ? 'لم يُرسل' : d.wallet === 'ok' ? 'قُبل ✓' : d.wallet === 'missing' || d.wallet === 'not-saved' ? 'البطاقة غير محفوظة'
    : /quota/i.test(d.wallet) ? 'تجاوز حد قوقل (3 في اليوم)' : `رُفض (${d.wallet})`
  return { web, wallet, accepted: d.web.some(ok) }
}
/** الآيفون داخل سفاري (لا من أيقونة الشاشة الرئيسية ولا من تطبيق رِنّ): أبل تمنع التنبيهات هنا */
const iosSafari = () => /iPhone|iPad|iPod/.test(navigator.userAgent) && !/RinnApp/.test(navigator.userAgent)
  && !(matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true)
type Me = { uses: number; vip: boolean; code: string; key: string; pushed: boolean; wallet: boolean; last: Delivery | null; orders: { token: string; label: string; status: string; shop: string }[] }

/** رمز العميل الثابت: يعرضه للكاشير بعد الدفع في أي محل، فيُربط طلبه به ويصله التنبيه */
export default function MyCode({ appleWallet, vapid, phone }: { appleWallet: boolean; vapid: string; phone: string }) {
  const [me, setMe] = useState<Me | null>(null)
  const [register, setRegister] = useState(false)
  const [phoneNo, setPhoneNo] = useState('')
  const [busy, setBusy] = useState(false)
  const [svg, setSvg] = useState('')
  const [note, setNote] = useState('')
  const [offline, setOffline] = useState(false)
  const [apple, setApple] = useState(true)
  /** آيفون داخل سفاري (ليس من أيقونة الشاشة الرئيسية): التنبيهات لا تعمل هنا إطلاقًا */
  const [inSafari, setInSafari] = useState(false)
  const [inApp, setInApp] = useState(false)
  const first = useRef(true)

  /** أثناء التسجيل وسؤال «السماح» لا ننتقل لصفحة أخرى، وإلا اختفى السؤال قبل أن يجيب */
  const signing = useRef(false)
  const claimed = useRef(false)

  const load = useCallback(async () => {
    if (signing.current) return
    try {
      const k = first.current ? new URLSearchParams(location.search).get('k') ?? '' : ''
      const next = await api<Me & { register?: boolean }>('/api/me', { k })
      first.current = false
      setOffline(false)
      if (next.register) return setRegister(true)
      if (signing.current) return
      setRegister(false); setMe(next)
      const stay = iosSafari() && !next.pushed // تبقى خطوات الآيفون أمامه، والطلب يظهر تحتها
      // مسح رمز الطلب من شاشة الكاشير: يُربط الطلب به فورًا
      const o = new URLSearchParams(location.search).get('o') ?? ''
      if (/^[\w-]{10,80}$/.test(o) && !claimed.current) {
        claimed.current = true
        await api(`/api/o/${o}/claim`, {}).catch(() => {})
        sessionStorage.setItem(`rinn-seen-${o}`, '1')
        if (!stay) return location.replace(`/o/${o}`)
      }
      if (stay) return
      // طلب جديد رُبط بالرمز: تُفتح صفحته مرة واحدة ليرى العميل رقمه ويرنّ جواله عند الجاهزية
      const fresh = next.orders.find((o) => !sessionStorage.getItem(`rinn-seen-${o.token}`))
      if (fresh) { sessionStorage.setItem(`rinn-seen-${fresh.token}`, '1'); location.assign(`/o/${fresh.token}`) }
    } catch { setOffline(true) }
  }, [])
  useEffect(() => {
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent)
    setApple(ios)
    // داخل تطبيق رِنّ للآيفون (أو الـ App Clip) الإشعارات من التطبيق نفسه، فلا خطوات ولا زر تفعيل
    const native = /RinnApp/.test(navigator.userAgent)
    setInApp(native)
    setInSafari(iosSafari())
    // لا نعرض تثبيت أيقونة: عامل التنبيهات يتثبّت بصمت مع «سماح»
    const offer = (e: Event) => e.preventDefault()
    window.addEventListener('beforeinstallprompt', offer)
    const pushReady = () => void load()
    window.addEventListener('rinn-push', pushReady)
    void load()
    const t = setInterval(() => { if (document.visibilityState === 'visible') void load() }, 3000)
    const seen = () => { if (document.visibilityState === 'visible') void load() }
    document.addEventListener('visibilitychange', seen)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', seen); window.removeEventListener('rinn-push', pushReady); window.removeEventListener('beforeinstallprompt', offer) }
  }, [load])
  useEffect(() => {
    if (!me) return
    void QRCode.toString(me.code, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#12312c' } }).then(setSvg)
    // أيقونة الشاشة الرئيسية في الآيفون تخزينها منفصل عن سفاري: المفتاح في الرابط يفتحها بالرمز نفسه
    if (inSafari) history.replaceState(null, '', `/me?k=${me.key}`)
    const link = document.createElement('link')
    link.rel = 'manifest'; link.href = `/me/manifest?k=${me.key}`
    document.head.append(link)
    return () => link.remove()
  }, [me?.code, me?.key, inSafari]) // eslint-disable-line react-hooks/exhaustive-deps

  const noPush = () => setNote(apple ? 'على الآيفون: أضف هذه الصفحة إلى الشاشة الرئيسية وافتحها من هناك، ثم فعّل التنبيهات.'
    : 'Notification' in window && Notification.permission === 'denied'
      ? 'الإشعارات مرفوضة لهذا الموقع، فلن يسألك المتصفح مرة أخرى. اضغط الأيقونة بجانب الرابط أعلى الشاشة، ثم الأذونات، ثم الإشعارات، واختر السماح.'
      : 'لم يُمنح الإذن. اضغط الزر مرة أخرى واختر «سماح». إن لم يظهر السؤال فشغّل إشعارات المتصفح من إعدادات الجوال.')
  const arm = async () => {
    try {
      const sub = await subscribePush(vapid)
      if (!sub) return noPush()
      await api('/api/me/push', sub)
      setMe((m) => m && { ...m, pushed: true })
      setNote('تم. سيصلك تنبيه كل طلب يُربط برمزك، حتى والتطبيق مغلق.')
    } catch { setNote('تعذّر تفعيل التنبيهات، حاول مرة أخرى.') }
  }
  // الإذن ممنوح من قبل: يُجدَّد الاشتراك بصمت عند كل فتح، فلا يضيع تنبيه بسبب اشتراك قديم أو مفتاح تغيّر
  const renewed = useRef(false)
  useEffect(() => {
    if (!me || renewed.current || /RinnApp/.test(navigator.userAgent)) return
    renewed.current = true
    void subscribePush(vapid, false).then(async (sub) => {
      if (sub) { await api('/api/me/push', sub); setMe((m) => m && { ...m, pushed: true }) }
      else if (me.pushed) setMe((m) => m && { ...m, pushed: false })
    }).catch(() => {})
  }, [me, vapid])
  const test = async () => {
    setNote('جارٍ الإرسال…')
    try {
      await api('/api/me/test', {})
      setNote('أقفل الجوال الآن. يصلك تنبيه خلال 15 ثانية. إن لم يصل فارجع هنا وانظر «نتيجة آخر إرسال».')
    } catch (e) { setNote(e instanceof ApiError ? e.message : 'تعذّر الإرسال.') }
  }

  if (register) {
    return (
      <main className="pager me">
        <p className="who"><img className="brand" src="/icon-192.png" alt="" />رِنّ RINN</p>
        <form className="signup" onSubmit={async (e) => {
          e.preventDefault(); setBusy(true); setNote('')
          // التسجيل ضغطة من العميل، فيُطلب إذن التنبيهات معها مباشرة
          try {
            signing.current = true
            setMe(await api<Me>('/api/me', { phone: phoneNo })); setRegister(false)
            // الطلب يُربط أولًا، فلا يضيع ربطه لو تأخر العميل في جواب «السماح»
            const o = new URLSearchParams(location.search).get('o') ?? ''
            if (/^[\w-]{10,80}$/.test(o)) await api(`/api/o/${o}/claim`, {}).catch(() => {})
            if (!inSafari) await arm()
            signing.current = false
            void load()
          }
          catch (err) { signing.current = false; setNote(err instanceof ApiError ? err.message : 'تعذّر التسجيل، حاول مرة أخرى.') }
          setBusy(false)
        }}>
          <h1>سجّل مرة واحدة</h1>
          <p>اكتب رقم جوالك، ثم اضغط «سماح» إذا سألك الجوال. بعدها أغلق كل شيء، ويصلك تنبيه بصوت عند جاهزية طلبك.</p>
          <label>رقم الجوال
            <input type="tel" inputMode="tel" dir="ltr" autoComplete="tel" placeholder="05xxxxxxxx" maxLength={16} required
              value={phoneNo} onChange={(e) => setPhoneNo(e.target.value)} /></label>
          {note && <p className="hint" role="alert">{note}</p>}
          <button className="btn go" disabled={busy || !phoneNo.trim()}>احصل على رمزي</button>
          <small className="terms">بالتسجيل توافق على <a href="/privacy">سياسة الخصوصية</a>.</small>
        </form>
        <footer className="by">
          <span>مقدم الخدمة <b>رِنّ RINN</b></span>
          {phone && <a href={`tel:${phone}`}>لطلب الخدمة تواصل <bdi dir="ltr">{phone}</bdi></a>}
        </footer>
      </main>
    )
  }

  return (
    <main className="pager me">
      <p className="who"><img className="brand" src="/icon-192.png" alt="" />رمزي في رِنّ</p>
      {offline && <p className="offline" role="alert">لا يوجد اتصال. الرمز المعروض ما زال صالحًا.</p>}
      <div className="stub-wrap"><div className="stub">
        <div className="face">
          <p>رمزك الثابت في كل المحلات</p>
          <div className="myqr" role="img" aria-label="رمزك الثابت" dangerouslySetInnerHTML={{ __html: svg }} />
        </div>
        <div className="state"><h1>اعرضه للكاشير بعد الدفع</h1></div>
      </div></div>
      {!!me?.uses && <p className="uses">استخدمت رِنّ {me.uses} مرة{me.vip && <em>عميل مميز</em>}</p>}
      <div className="panel">
        {me?.orders.map((o) => (
          <a key={o.token} className={`live ${o.status}`} href={`/o/${o.token}`}>
            <b>{o.status === 'ready' ? 'طلبك جاهز' : 'قيد التحضير'}</b>
            <span>طلب {o.label} من {o.shop}</span>
          </a>
        ))}
        {me && appleWallet && apple && <a className="btn go" href="/api/me/apple">أضف البطاقة إلى محفظة Apple</a>}
        {me && inSafari && (
          <div className="steps">
            <b>ليصلك التنبيه والجوال مقفل</b>
            <ol>
              <li>اضغط زر المشاركة <span className="share" aria-label="زر المشاركة"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M12 15V3M8 7l4-4 4 4M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" /></svg></span> أسفل سفاري.</li>
              <li>اختر «إضافة إلى الشاشة الرئيسية» ثم «إضافة».</li>
              <li>افتح أيقونة «رمزي» من الشاشة الرئيسية واضغط «فعّل التنبيهات».</li>
            </ol>
            <small>مرة واحدة فقط. يحتاج آيفون بنظام 16.4 أو أحدث.</small>
          </div>
        )}
        {me && !inSafari && !inApp && !me.pushed && <button className="btn go" onClick={arm}>فعّل التنبيهات</button>}
        {me?.pushed && <p className="hint">التنبيهات مفعّلة ✓ أغلق كل شيء، ويصلك التنبيه عند جاهزية طلبك.</p>}
        {me?.pushed && !inApp && !inSafari && <button className="btn quiet" onClick={test}>جرّب التنبيه والجوال مقفل</button>}
        {me && inApp && !me.pushed && <p className="warn">الإشعارات متوقفة لهذا التطبيق. فعّلها من إعدادات الآيفون ليصلك تنبيه الجاهزية.</p>}
        {me && !inSafari && !inApp && !me.pushed && <p className="warn">التنبيهات غير مفعّلة: لن يصلك شيء بعد إغلاق الصفحة.</p>}
        {note && <p className="hint" role="status">{note}</p>}
        {me?.last && !inApp && (() => { const r = report(me.last); return (
          <details className="install">
            <summary>نتيجة آخر إرسال</summary>
            <p>{me.last.kind === 'test' ? 'تجربة' : 'طلب'}، {new Date(me.last.at).toLocaleTimeString('ar-SA-u-nu-latn', { hour: 'numeric', minute: '2-digit' })}.</p>
            <p>التنبيه المباشر: {r.web}</p>
            {me.last.wallet !== null && <p>محفظة Google: {r.wallet}</p>}
            {r.accepted && !apple && <p>قُبل ولم يظهر على جوالك؟ المانع من الجوال: في إعدادات الجوال، التطبيقات، ثم Chrome، شغّل الإشعارات، واجعل البطارية «غير مقيّدة»، واسمح بالتشغيل التلقائي إن وُجد.</p>}
          </details>) })()}
      </div>
      <footer className="by">
        <span>مقدم الخدمة <b>رِنّ RINN</b></span>
        {phone && <a href={`tel:${phone}`}>لطلب الخدمة تواصل <bdi dir="ltr">{phone}</bdi></a>}
      </footer>
    </main>
  )
}
