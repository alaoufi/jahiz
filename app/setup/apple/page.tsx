'use client'
import { useEffect, useState } from 'react'
import forge from 'node-forge'

// تُنشأ شهادة محفظة أبل هنا، في متصفح المالك، دون Mac:
// 1) مفتاح سري وطلب توقيع (CSR) يُرفع إلى أبل، 2) شهادة أبل تُحوَّل مع المفتاح إلى قيمتين تُلصقان في Cloudflare.
// المفتاح لا يُرسل إلى أي خادم. يبقى في هذا المتصفح حتى تمسحه.
const SAVED = 'rinn-apple-key'
const b64 = (s: string) => btoa(s)
const read = () => { try { return localStorage.getItem(SAVED) ?? '' } catch { return '' } }

export default function AppleSetup() {
  const [key, setKey] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [out, setOut] = useState<{ cert: string; key: string } | null>(null)
  useEffect(() => setKey(read()), [])

  const makeCsr = () => {
    setBusy(true); setError('')
    forge.pki.rsa.generateKeyPair({ bits: 2048, workers: -1 }, (err, pair) => {
      setBusy(false)
      if (err) return setError('تعذر إنشاء المفتاح، أعد المحاولة.')
      const csr = forge.pki.createCertificationRequest()
      csr.publicKey = pair.publicKey
      csr.setSubject([{ name: 'commonName', value: 'RINN Pass' }, { name: 'countryName', value: 'SA' }])
      csr.sign(pair.privateKey, forge.md.sha256.create())
      const keyPem = forge.pki.privateKeyToPem(pair.privateKey)
      try { localStorage.setItem(SAVED, keyPem) } catch { /* يبقى في الذاكرة فقط */ }
      setKey(keyPem)
      const a = document.createElement('a')
      a.href = URL.createObjectURL(new Blob([forge.pki.certificationRequestToPem(csr)], { type: 'application/pkcs10' }))
      a.download = 'rinn.certSigningRequest'
      a.click()
    })
  }

  const readCert = async (file: File) => {
    setError('')
    try {
      const bytes = new Uint8Array(await file.arrayBuffer())
      let der = ''
      for (const b of bytes) der += String.fromCharCode(b)
      const cert = forge.pki.certificateFromAsn1(forge.asn1.fromDer(der))
      const priv = forge.pki.privateKeyFromPem(key)
      const pub = cert.publicKey as forge.pki.rsa.PublicKey
      if (pub.n.compareTo(priv.n) !== 0) return setError('هذه الشهادة لا تطابق المفتاح المحفوظ في هذا المتصفح. استخدم الشهادة الصادرة لطلب التوقيع الذي نزّلته من هنا.')
      setOut({ cert: b64(forge.pki.certificateToPem(cert)), key: b64(key) })
    } catch { setError('تعذرت قراءة الملف. اختر ملف pass.cer الذي نزّلته من أبل.') }
  }

  const copy = (v: string) => navigator.clipboard.writeText(v)
  const clear = () => { try { localStorage.removeItem(SAVED) } catch { /* */ } setKey(''); setOut(null) }

  return (
    <main className="form" dir="rtl">
      <h1>شهادة محفظة أبل</h1>
      <p>المفتاح السري يُنشأ في متصفحك هذا ولا يُرسل إلى أي مكان. استخدم المتصفح نفسه في الخطوتين.</p>
      {error && <p role="alert"><b>{error}</b></p>}

      <h2>١. طلب التوقيع</h2>
      {key ? <p>✓ المفتاح محفوظ في هذا المتصفح.</p> : null}
      <button className="btn go" disabled={busy} onClick={makeCsr}>
        {busy ? 'جارٍ الإنشاء…' : key ? 'إنشاء طلب جديد (يستبدل المفتاح)' : 'إنشاء طلب التوقيع وتنزيله'}
      </button>
      <p>ارفع الملف <b dir="ltr">rinn.certSigningRequest</b> إلى أبل عند إنشاء شهادة Pass Type ID، ثم نزّل الشهادة <b dir="ltr">pass.cer</b>.</p>

      <h2>٢. شهادة أبل</h2>
      <label>اختر ملف pass.cer
        <input type="file" accept=".cer,.crt,.der" disabled={!key} onChange={(e) => e.target.files?.[0] && readCert(e.target.files[0])} />
      </label>

      {out && <>
        <h2>٣. انسخ إلى Cloudflare</h2>
        <p>في Runtime variables and secrets، أضف كل قيمة من نوع <b>Secret</b> بالاسم المكتوب:</p>
        <label>APPLE_PASS_CERT<textarea readOnly rows={3} dir="ltr" value={out.cert} /></label>
        <button className="btn" onClick={() => copy(out.cert)}>نسخ الشهادة</button>
        <label>APPLE_PASS_KEY<textarea readOnly rows={3} dir="ltr" value={out.key} /></label>
        <button className="btn" onClick={() => copy(out.key)}>نسخ المفتاح السري</button>
        <p>بعد الحفظ في Cloudflare امسح المفتاح من هذا المتصفح.</p>
        <button className="btn stop" onClick={clear}>مسح المفتاح من هذا المتصفح</button>
      </>}
    </main>
  )
}
