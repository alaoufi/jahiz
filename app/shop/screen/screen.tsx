'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import QRCode from 'qrcode'
import type { ScreenState } from '@/lib/ticket'
import { ApiError, api } from '../../client'

/** شاشة أمام العميل (جوال أو آيباد): رمز جديد لكل عميل، يمسحه فيأخذ رقمه ويرنّ جواله عند الجاهزية */
export default function Screen({ name, branch, logo }: { name: string; branch: string | null; logo: string | null }) {
  const [s, setS] = useState<ScreenState | null>(null)
  const [svg, setSvg] = useState('')
  const [taken, setTaken] = useState('')
  const [offline, setOffline] = useState(false)
  const [full, setFull] = useState(false)
  const shown = useRef<string | null>(null)
  const busy = useRef(false)
  const active = useRef(0)

  const load = useCallback(async () => {
    if (busy.current) return
    busy.current = true
    try {
      const v = await api<ScreenState>('/api/shop/screen', { shown: shown.current })
      if (v.taken) { setTaken(v.taken); active.current = Date.now() }
      if (v.token !== shown.current) {
        active.current = Date.now()
        setSvg(v.token ? await QRCode.toString(`${location.origin}/o/${v.token}`, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#12312c' } }) : '')
        shown.current = v.token
      }
      setS(v); setOffline(false)
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) location.href = '/login'
      setOffline(true)
    }
    busy.current = false
  }, [])

  useEffect(() => {
    active.current = Date.now()
    void load()
    let last = Date.now()
    // سريعة وقت الزحام، ومتباعدة إن لم يمسح أحد منذ 3 دقائق
    const t = setInterval(() => {
      if (document.hidden || Date.now() - last < (Date.now() - active.current < 180_000 ? 2900 : 7900)) return
      last = Date.now(); void load()
    }, 1000)
    // الشاشة لا تنطفئ ما دامت الصفحة ظاهرة
    let lock: { release: () => Promise<void> } | undefined
    const awake = () => {
      if (document.hidden) return
      void load()
      ;(navigator as unknown as { wakeLock?: { request: (k: string) => Promise<typeof lock> } }).wakeLock?.request('screen').then((l) => { lock = l }, () => {})
    }
    awake()
    document.addEventListener('visibilitychange', awake)
    const fs = () => setFull(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', fs)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', awake); document.removeEventListener('fullscreenchange', fs); void lock?.release().catch(() => {}) }
  }, [load])
  useEffect(() => {
    if (!taken) return
    const t = setTimeout(() => setTaken(''), 6000)
    return () => clearTimeout(t)
  }, [taken])

  const mode = async (on: boolean) => {
    try { await api('/api/shop/numbering', { on }); await load() } catch { setOffline(true) }
  }

  return (
    <main className="screen">
      <header>{logo && <img src={logo} alt="" />}<b>{name}{branch && <small> · {branch}</small>}</b></header>
      <p className={`took${taken ? ' show' : ''}`} role="status">{taken && <>تم ✓ رقمك <b>{taken}</b>، سيرنّ جوالك عند الجاهزية</>}</p>
      {s?.token ? (
        <section>
          <h1>{s.label ? <>طلب رقم <b>{s.label}</b></> : 'امسح الرمز بكاميرا جوالك'}</h1>
          <div className="qr" role="img" aria-label="رمز الطلب" dangerouslySetInnerHTML={{ __html: svg }} />
          <p>{s.label ? 'امسح الرمز بكاميرا جوالك، ويرنّ جوالك عند جاهزية طلبك.' : 'تأخذ رقمك، ويرنّ جوالك عند جاهزية طلبك. بلا تطبيق.'}</p>
        </section>
      ) : s && (
        <section>
          <h1>{s.stopped ? 'الخدمة متوقفة الآن' : 'أهلًا بك'}</h1>
          <p>{s.stopped ? 'راجع الكاشير.' : 'اطلب من الكاشير، ويظهر رمز طلبك هنا.'}</p>
        </section>
      )}
      {offline && <p className="off" role="alert">انقطع الاتصال، نحاول من جديد.</p>}
      {!full && s && (
        <footer>
          <fieldset>
            <legend>رقم العميل</legend>
            <button aria-pressed={s.auto} onClick={() => mode(true)}>تلقائي بالمسح</button>
            <button aria-pressed={!s.auto} onClick={() => mode(false)}>يكتبه الكاشير</button>
          </fieldset>
          <button className="btn go" onClick={() => document.documentElement.requestFullscreen?.().catch(() => {})}>ملء الشاشة</button>
          <a className="btn quiet" href="/shop">رجوع للطلبات</a>
        </footer>
      )}
    </main>
  )
}
