'use client'
import QRCode from 'qrcode'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ApiError, api } from '../client'

const key = (b64: string) =>
  Uint8Array.from(atob(b64.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))
type Me = { uses: number; vip: boolean; code: string; key: string; pushed: boolean; wallet: boolean; orders: { token: string; label: string; status: string; shop: string }[] }

/** رمز العميل الثابت: يعرضه للكاشير بعد الدفع في أي محل، فيُربط طلبه به ويصله التنبيه */
export default function MyCode({ google, vapid, phone }: { google: boolean; vapid: string; phone: string }) {
  const [me, setMe] = useState<Me | null>(null)
  const [register, setRegister] = useState(false)
  const [phoneNo, setPhoneNo] = useState('')
  const [busy, setBusy] = useState(false)
  const [svg, setSvg] = useState('')
  const [note, setNote] = useState('')
  const [offline, setOffline] = useState(false)
  const [apple, setApple] = useState(true)
  const first = useRef(true)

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
    setApple(/iPhone|iPad|iPod/.test(navigator.userAgent))
    void load()
    const t = setInterval(() => { if (document.visibilityState === 'visible') void load() }, 3000)
    const seen = () => { if (document.visibilityState === 'visible') void load() }
    document.addEventListener('visibilitychange', seen)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', seen) }
  }, [load])
  useEffect(() => {
    if (!me) return
    void QRCode.toString(me.code, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#12312c' } }).then(setSvg)
    const link = document.createElement('link')
    link.rel = 'manifest'; link.href = `/me/manifest?k=${me.key}`
    document.head.append(link)
    return () => link.remove()
  }, [me?.code, me?.key]) // eslint-disable-line react-hooks/exhaustive-deps

  const arm = async () => {
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
      return setNote(apple ? 'على الآيفون: أضف الصفحة إلى الشاشة الرئيسية أولًا، ثم فعّل التنبيهات منها.' : 'هذا المتصفح لا يدعم التنبيهات. أبقِ صفحة الطلب مفتوحة.')
    }
    try {
      if ((await Notification.requestPermission()) !== 'granted') return setNote('لم تسمح بالتنبيهات. اسمح بها من إعدادات المتصفح.')
      await navigator.serviceWorker.register('/sw.js')
      const reg = await navigator.serviceWorker.ready
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key(vapid) })
      await api('/api/me/push', sub.toJSON())
      setMe((m) => m && { ...m, pushed: true })
      setNote('تم. سيصلك تنبيه كل طلب يُربط برمزك.')
    } catch { setNote('تعذّر تفعيل التنبيهات، حاول مرة أخرى.') }
  }

  if (register) {
    return (
      <main className="pager me">
        <p className="who"><img className="brand" src="/icon-192.png" alt="" />رِنّ RINN</p>
        <form className="signup" onSubmit={async (e) => {
          e.preventDefault(); setBusy(true); setNote('')
          try { setMe(await api<Me>('/api/me', { phone: phoneNo })); setRegister(false) }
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
        {me?.wallet && <p className="hint">بطاقتك في محفظة Google: اعرض رمزها للكاشير.</p>}
        {me && !me.pushed && <button className={google && !apple && !me.wallet ? 'btn quiet' : 'btn go'} onClick={arm}>فعّل التنبيهات</button>}
        {me?.pushed && <p className="hint">التنبيهات مفعّلة: يرنّ جوالك عند جاهزية أي طلب.</p>}
        {note && <p className="hint" role="status">{note}</p>}
        <details className="install">
          <summary>احفظ الرمز على الشاشة الرئيسية</summary>
          <p>{apple ? 'اضغط زر المشاركة في سفاري ثم «إضافة إلى الشاشة الرئيسية». يفتح رمزك بضغطة، ومنها تفعّل التنبيهات.'
            : 'افتح قائمة المتصفح ثم «إضافة إلى الشاشة الرئيسية» أو «تثبيت التطبيق». يفتح رمزك بضغطة.'}</p>
        </details>
      </div>
      <footer className="by">
        <span>مقدم الخدمة <b>رِنّ RINN</b></span>
        {phone && <a href={`tel:${phone}`}>لطلب الخدمة تواصل <bdi dir="ltr">{phone}</bdi></a>}
      </footer>
    </main>
  )
}
