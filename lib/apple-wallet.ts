import { createHash, createHmac } from 'node:crypto'
import forge from 'node-forge'
import { zipSync } from 'fflate'
import { safeEqual } from './auth'
import { q } from './db'
import { appUrl } from './env'
import { adminKey } from './keys'
import { head } from './google-wallet'
import { getCard, getLogo, latestOrder, orgPlaces } from './store'

// شهادة أبل الوسيطة (Apple WWDR G4، عامة، صالحة حتى 2030-12-10). تُرفق مع كل توقيع.
const WWDR = `-----BEGIN CERTIFICATE-----
MIIEVTCCAz2gAwIBAgIUE9x3lVJx5T3GMujM/+Uh88zFztIwDQYJKoZIhvcNAQEL
BQAwYjELMAkGA1UEBhMCVVMxEzARBgNVBAoTCkFwcGxlIEluYy4xJjAkBgNVBAsT
HUFwcGxlIENlcnRpZmljYXRpb24gQXV0aG9yaXR5MRYwFAYDVQQDEw1BcHBsZSBS
b290IENBMB4XDTIwMTIxNjE5MzYwNFoXDTMwMTIxMDAwMDAwMFowdTFEMEIGA1UE
Aww7QXBwbGUgV29ybGR3aWRlIERldmVsb3BlciBSZWxhdGlvbnMgQ2VydGlmaWNh
dGlvbiBBdXRob3JpdHkxCzAJBgNVBAsMAkc0MRMwEQYDVQQKDApBcHBsZSBJbmMu
MQswCQYDVQQGEwJVUzCCASIwDQYJKoZIhvcNAQEBBQADggEPADCCAQoCggEBANAf
eKp6JzKwRl/nF3bYoJ0OKY6tPTKlxGs3yeRBkWq3eXFdDDQEYHX3rkOPR8SGHgjo
v9Y5Ui8eZ/xx8YJtPH4GUnadLLzVQ+mxtLxAOnhRXVGhJeG+bJGdayFZGEHVD41t
QSo5SiHgkJ9OE0/QjJoyuNdqkh4laqQyziIZhQVg3AJK8lrrd3kCfcCXVGySjnYB
5kaP5eYq+6KwrRitbTOFOCOL6oqW7Z+uZk+jDEAnbZXQYojZQykn/e2kv1MukBVl
PNkuYmQzHWxq3Y4hqqRfFcYw7V/mjDaSlLfcOQIA+2SM1AyB8j/VNJeHdSbCb64D
YyEMe9QbsWLFApy9/a8CAwEAAaOB7zCB7DASBgNVHRMBAf8ECDAGAQH/AgEAMB8G
A1UdIwQYMBaAFCvQaUeUdgn+9GuNLkCm90dNfwheMEQGCCsGAQUFBwEBBDgwNjA0
BggrBgEFBQcwAYYoaHR0cDovL29jc3AuYXBwbGUuY29tL29jc3AwMy1hcHBsZXJv
b3RjYTAuBgNVHR8EJzAlMCOgIaAfhh1odHRwOi8vY3JsLmFwcGxlLmNvbS9yb290
LmNybDAdBgNVHQ4EFgQUW9n6HeeaGgujmXYiUIY+kchbd6gwDgYDVR0PAQH/BAQD
AgEGMBAGCiqGSIb3Y2QGAgEEAgUAMA0GCSqGSIb3DQEBCwUAA4IBAQA/Vj2e5bbD
eeZFIGi9v3OLLBKeAuOugCKMBB7DUshwgKj7zqew1UJEggOCTwb8O0kU+9h0UoWv
p50h5wESA5/NQFjQAde/MoMrU1goPO6cn1R2PWQnxn6NHThNLa6B5rmluJyJlPef
x4elUWY0GzlxOSTjh2fvpbFoe4zuPfeutnvi0v/fYcZqdUmVIkSoBPyUuAsuORFJ
EtHlgepZAE9bPFo22noicwkJac3AfOriJP6YRLj477JxPxpd1F1+M02cHSS+APCQ
A1iZQT0xWmJArzmoUUOSqwSonMJNsUvSq3xKX+udO7xPiEAGE/+QF4oIRynoYpgp
pU8RBWk6z/Kf
-----END CERTIFICATE-----`

/** محفظة أبل تعمل فقط إذا اكتملت مفاتيحها في Cloudflare */
export const appleEnabled = () => !!(appUrl() && process.env.APPLE_PASS_TYPE_ID && process.env.APPLE_TEAM_ID
  && process.env.APPLE_PASS_CERT && process.env.APPLE_PASS_KEY)

const passType = () => process.env.APPLE_PASS_TYPE_ID!
/** صفحة الإعداد تعطي الشهادة والمفتاح سطرًا واحدًا (base64) حتى لا تضيع أسطرها عند اللصق في Cloudflare */
const pem = (v: string) => (v.includes('-----BEGIN') ? v : Buffer.from(v.trim(), 'base64').toString('utf8'))
/** رمز ثابت لكل بطاقة، تقدّمه المحفظة عند طلب التحديث */
export const passAuth = (cardId: string) => createHmac('sha256', adminKey()).update(`apple:${cardId}`).digest('hex')
export const validAuth = (header: string | null, cardId: string) => safeEqual(header ?? '', `ApplePass ${passAuth(cardId)}`)

const hex = (c: string) => `rgb(${parseInt(c.slice(1, 3), 16)}, ${parseInt(c.slice(3, 5), 16)}, ${parseInt(c.slice(5, 7), 16)})`
const COLORS: Record<string, string> = { ready: '#0B8F4D', picked_up: '#4A5A56', cancelled: '#4A5A56' }

export const welcomeText = (s: { shop_name: string; welcome: string | null }) => s.welcome ?? `أهلًا بك في ${s.shop_name} 👋`

async function passJson(cardId: string) {
  const card = (await getCard(cardId))!
  const order = await latestOrder(cardId)
  const current = order && order.status !== 'expired' ? order : null
  const places = await orgPlaces(card.shop_id)
  return {
    formatVersion: 1,
    passTypeIdentifier: passType(), teamIdentifier: process.env.APPLE_TEAM_ID!, serialNumber: card.id,
    organizationName: card.shop_name, description: `بطاقة ${card.shop_name}`, logoText: card.shop_name,
    backgroundColor: hex((current && COLORS[current.status]) ?? '#16302B'),
    foregroundColor: 'rgb(255, 255, 255)', labelColor: 'rgb(200, 232, 216)',
    webServiceURL: `${appUrl()}/api/apple`, authenticationToken: passAuth(card.id),
    storeCard: {
      // مختصرة مثل بطاقة قوقل: الحالة كبيرة، ورقم الطلب فوقها
      primaryFields: [{ key: 'status', label: current ? `طلب رقم ${current.label}` : 'رِنّ',
        value: current ? head(current.status, card) : 'لا يوجد طلب حالي', changeMessage: `${card.shop_name}: %@` }],
      backFields: [
        ...(current?.status === 'picked_up' ? [{ key: 'rate', label: 'قيّم طلبك (اختياري)', value: `${appUrl()}/o/${current.token}` }] : []),
        { key: 'how', label: 'الرمز', value: 'اعرض الرمز للكاشير ليُربط طلبك القادم بهذه البطاقة.' },
      ],
    },
    barcodes: [{ format: 'PKBarcodeFormatQR', message: card.token, messageEncoding: 'iso-8859-1',
      altText: 'اعرضه للكاشير' }],
    // عند الاقتراب من المحل يعرض الآيفون البطاقة على شاشة القفل مع رسالة الترحيب
    ...(places.length ? {
      locations: places.map((p) => ({ latitude: p.lat, longitude: p.lng, relevantText: welcomeText({ shop_name: card.shop_name, welcome: p.welcome }) })),
      maxDistance: 150,
    } : {}),
  }
}

let icon: Uint8Array | undefined
async function iconPng() {
  if (!icon) {
    const res = await fetch(`${appUrl()}/icon-192.png`, { signal: AbortSignal.timeout(8000) })
    if (!res.ok) throw new Error(`icon fetch failed: ${res.status}`)
    icon = new Uint8Array(await res.arrayBuffer())
  }
  return icon
}

/** توقيع PKCS#7 منفصل لملف manifest.json بشهادة البطاقة، مع شهادة أبل الوسيطة */
function sign(manifest: Uint8Array) {
  const p7 = forge.pkcs7.createSignedData()
  p7.content = forge.util.createBuffer(forge.util.binary.raw.encode(manifest))
  const cert = forge.pki.certificateFromPem(pem(process.env.APPLE_PASS_CERT!))
  p7.addCertificate(cert)
  p7.addCertificate(forge.pki.certificateFromPem(WWDR))
  p7.addSigner({
    key: forge.pki.privateKeyFromPem(pem(process.env.APPLE_PASS_KEY!)), certificate: cert,
    digestAlgorithm: forge.pki.oids.sha256,
    authenticatedAttributes: [
      { type: forge.pki.oids.contentType, value: forge.pki.oids.data },
      { type: forge.pki.oids.messageDigest },
      { type: forge.pki.oids.signingTime, value: new Date() as unknown as string },
    ],
  })
  p7.sign({ detached: true })
  return forge.util.binary.raw.decode(forge.asn1.toDer(p7.toAsn1()).getBytes())
}

/** ملف .pkpass: صور البطاقة ووصفها وقائمة بصماتها وتوقيعها، في ملف zip واحد */
export async function buildPass(cardId: string) {
  const png = await iconPng()
  const card = (await getCard(cardId))!
  const shopLogo = await getLogo(card.shop_id)
  const logo = shopLogo ? new Uint8Array(Buffer.from(shopLogo.slice(shopLogo.indexOf(',') + 1), 'base64')) : png
  const files: Record<string, Uint8Array> = {
    'pass.json': new TextEncoder().encode(JSON.stringify(await passJson(cardId))),
    'icon.png': png, 'icon@2x.png': png, 'logo.png': logo, 'logo@2x.png': logo,
  }
  const manifest = new TextEncoder().encode(JSON.stringify(Object.fromEntries(
    Object.entries(files).map(([name, data]) => [name, createHash('sha1').update(data).digest('hex')]))))
  return zipSync({ ...files, 'manifest.json': manifest, signature: sign(manifest) }, { level: 0 })
}

export const passHeaders = {
  'content-type': 'application/vnd.apple.pkpass',
  'content-disposition': 'attachment; filename="card.pkpass"',
  'cache-control': 'no-store',
}

/** يُعلم أجهزة أبل المسجلة أن البطاقة تغيّرت. يعمل فقط إذا رُبطت شهادة APNs بالعامل (APPLE_APNS). */
export async function syncApple(cardId: string) {
  await q('update cards set apple_updated = ?2 where id = ?1', [cardId, Date.now()])
  const regs = await q<{ push_token: string }>('select push_token from apple_regs where card_id = ?1', [cardId])
  if (!regs.length) return
  let apns: { fetch: typeof fetch } | undefined
  try {
    const { getCloudflareContext } = await import('@opennextjs/cloudflare')
    apns = (getCloudflareContext().env as any).APPLE_APNS
  } catch { /* محليًا لا يوجد ربط */ }
  if (!apns) return
  await Promise.allSettled(regs.map(async ({ push_token }) => {
    const res = await apns.fetch(`https://api.push.apple.com/3/device/${push_token}`, {
      method: 'POST', headers: { 'apns-topic': passType(), 'apns-push-type': 'background' }, body: '{}',
    })
    if (res.status === 410) await q('delete from apple_regs where push_token = ?1', [push_token])
    else if (!res.ok) console.error('apns failed', res.status, await res.text().catch(() => ''))
  }))
}
