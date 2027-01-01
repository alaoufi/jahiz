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
  return { web, wallet }
}
type Me = { uses: number; vip: boolean; code: string; key: string; pushed: boolean; wallet: boolean; last: Delivery | null; orders: { token: string; label: string; status: string; shop: string }[] }

/** رمز العميل الثابت: يعرضه للكاشير بعد الدفع في أي محل، فيُربط طلبه به ويصله التنبيه */
export default function MyCode({ google, appleWallet, vapid, phone }: { google: boolean; appleWallet: boolean; vapid: string; phone: string }) {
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

  /** المحفظة متاحة لهذا الجوال: هي قناة التنبيه الوحيدة، ولا يُطلب إذن المتصفح إطلاقًا */
  const byWallet = apple ? appleWallet : google

  const load = useCallback(async () => {
    try {
      const k = first.current ? new URLSearchParams(location.search).get('k') ?? '' : ''
      const next = await api<Me & { register?: boolean }>('/api/me', { k })
      first.current = false
      setOffline(false)
      if (next.register) return setRegister(true)
      setRegister(false); setMe(next)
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
    setInSafari(ios && !native && !(matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true))
    const pushReady = () => void load()
    window.addEventListener('rinn-push', pushReady)
    void load()
    const t = setInterval(() => { if (document.visibilityState === 'visible') void load() }, 3000)
    const seen = () => { if (document.visibilityState === 'visible') void load() }
    document.addEventListener('visibilitychange', seen)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', seen); window.removeEventListener('rinn-push', pushReady) }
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
    if (!me || byWallet || renewed.current || /RinnApp/.test(navigator.userAgent)) return
    renewed.current = true
    void subscribePush(vapid, false).then(async (sub) => {
      if (sub) { await api('/api/me/push', sub); setMe((m) => m && { ...m, pushed: true }) }
      else if (me.pushed) setMe((m) => m && { ...m, pushed: false })
    }).catch(() => {})
  }, [me, vapid, byWallet])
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
            setMe(await api<Me>('/api/me', { phone: phoneNo })); setRegister(false)
            if (!inSafari && !byWallet) await arm()
            // أندرويد: تُفتح شاشة الإضافة إلى محفظة Google مباشرة، فلا يبقى للعميل إلا ضغطة «إضافة»
            if (google && !apple) location.assign('/api/me/google')
            // آيفون: تُفتح نافذة الإضافة إلى محفظة أبل مباشرة
            if (appleWallet && /iPhone|iPad|iPod/.test(navigator.userAgent)) location.assign('/api/me/apple')
          }
          catch (err) { setNote(err instanceof ApiError ? err.message : 'تعذّر التسجيل، حاول مرة أخرى.') }
          setBusy(false)
        }}>
          <h1>سجّل مرة واحدة</h1>
          <p>اكتب رقم جوالك لتحصل على رمزك الثابت. تعرضه للكاشير في أي محل، ويرنّ جوالك عند جاهزية طلبك.</p>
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
        {me && google && !apple && !me.wallet && <a className="btn go" href="/api/me/google">ثبّت البطاقة في محفظة Google</a>}
        {me?.wallet && <p className="hint">بطاقتك في محفظة Google ✓ اعرضها للكاشير، وعليها يصلك تنبيه الجاهزية.</p>}
        {me && appleWallet && apple && <a className="btn go" href="/api/me/apple">أضف البطاقة إلى محفظة Apple</a>}
        {me && inSafari && !byWallet && (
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
        {me && !byWallet && !inSafari && !inApp && !me.pushed && <button className="btn go" onClick={arm}>فعّل التنبيهات</button>}
        {me?.pushed && !byWallet && <p className="hint">التنبيهات مفعّلة ✓ يصلك التنبيه حتى والتطبيق مغلق.</p>}
        {me && !inApp && !inSafari && (byWallet ? me.wallet : me.pushed) && <button className="btn quiet" onClick={test}>جرّب التنبيه والجوال مقفل</button>}
        {me && inApp && !me.pushed && <p className="warn">الإشعارات متوقفة لهذا التطبيق. فعّلها من إعدادات الآيفون ليصلك تنبيه الجاهزية.</p>}
        {me && !byWallet && !inSafari && !inApp && !me.pushed && <p className="warn">التنبيهات غير مفعّلة: لن يصلك شيء والتطبيق مغلق.</p>}
        {me && byWallet && !apple && !me.wallet && <p className="warn">أضف البطاقة إلى المحفظة ليصلك تنبيه جاهزية طلبك.</p>}
        {note && <p className="hint" role="status">{note}</p>}
        {me?.last && !inApp && (() => { const r = report(me.last); return (
          <details className="install">
            <summary>نتيجة آخر إرسال</summary>
            <p>{me.last.kind === 'test' ? 'تجربة' : 'طلب'}، {new Date(me.last.at).toLocaleTimeString('ar-SA-u-nu-latn', { hour: 'numeric', minute: '2-digit' })}.</p>
            {!byWallet && <p>المتصفح: {r.web}</p>}
            {!apple && <p>محفظة Google: {r.wallet}</p>}
            {me.last.wallet === 'ok' && !apple && <p>قُبل ولم يظهر على جوالك؟ المانع من الجوال: في إعدادات الجوال، التطبيقات، ثم محفظة Google (Google Wallet)، شغّل الإشعارات، واجعل البطارية «غير مقيّدة»، واسمح بالتشغيل التلقائي إن وُجد.</p>}
          </details>) })()}
        {!byWallet && !inSafari && !inApp && <details className="install">
          <summary>احفظ الرمز على الشاشة الرئيسية</summary>
          <p>{apple ? 'اضغط زر المشاركة في سفاري ثم «إضافة إلى الشاشة الرئيسية». يفتح رمزك بضغطة، ومنها تفعّل التنبيهات.'
            : 'افتح قائمة المتصفح ثم «إضافة إلى الشاشة الرئيسية» أو «تثبيت التطبيق». يفتح رمزك بضغطة.'}</p>
        </details>}
      </div>
      <footer className="by">
        <span>مقدم الخدمة <b>رِنّ RINN</b></span>
        {phone && <a href={`tel:${phone}`}>لطلب الخدمة تواصل <bdi dir="ltr">{phone}</bdi></a>}
      </footer>
    </main>
  )
}
