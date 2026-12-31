import QRCode from 'qrcode'
import { headers } from 'next/headers'
import { appUrl } from '@/lib/env'
import PrintButton from './print'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'ملصق التسجيل في رِنّ' }

/** ملصق يوضع عند الكاشير: يمسحه العميل الجديد مرة واحدة فيحصل على رمزه الثابت ويحفظه */
export default async function Poster() {
  const h = await headers()
  const base = appUrl() || `${h.get('x-forwarded-proto') ?? 'https'}://${h.get('host')}`
  const svg = await QRCode.toString(`${base}/me`, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#12312c' } })
  return (
    <main className="poster">
      <article>
        <p className="brand"><img src="/icon-192.png" alt="" />رِنّ RINN</p>
        <h1>سجّل مرة واحدة</h1>
        <p className="lead">امسح الرمز بكاميرا جوالك واحفظ رمزك الثابت</p>
        <div className="qr" role="img" aria-label="رمز التسجيل" dangerouslySetInnerHTML={{ __html: svg }} />
        <ol>
          <li>امسح هذا الرمز بكاميرا جوالك.</li>
          <li>احفظ رمزك في المحفظة أو على الشاشة الرئيسية.</li>
          <li>اعرض رمزك للكاشير بعد الدفع، ويرنّ جوالك عند جاهزية طلبك.</li>
        </ol>
      </article>
      <PrintButton />
    </main>
  )
}
