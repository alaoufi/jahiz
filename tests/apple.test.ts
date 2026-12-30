import { createHash } from 'node:crypto'
import { expect, test, vi } from 'vitest'
import forge from 'node-forge'
import { unzipSync } from 'fflate'
process.env.LOCAL_DB = ':memory:'

// شهادة تجريبية ذاتية التوقيع بدل شهادة أبل
const keys = forge.pki.rsa.generateKeyPair(2048)
const cert = forge.pki.createCertificate()
cert.publicKey = keys.publicKey
cert.serialNumber = '01'
cert.validity.notBefore = new Date(Date.now() - 864e5)
cert.validity.notAfter = new Date(Date.now() + 864e5)
cert.setSubject([{ name: 'commonName', value: 'test' }])
cert.setIssuer([{ name: 'commonName', value: 'test' }])
cert.sign(keys.privateKey, forge.md.sha256.create())
Object.assign(process.env, {
  APP_URL: 'https://example.test', APPLE_PASS_TYPE_ID: 'pass.test.rinn', APPLE_TEAM_ID: 'TEAM123456',
  APPLE_PASS_CERT: Buffer.from(forge.pki.certificateToPem(cert)).toString('base64'),
  APPLE_PASS_KEY: forge.pki.privateKeyToPem(keys.privateKey),
})
vi.stubGlobal('fetch', async () => new Response(new Uint8Array([137, 80, 78, 71])))

const { q } = await import('../lib/db')
const s = await import('../lib/store')
const apple = await import('../lib/apple-wallet')

test('بطاقة أبل: الملفات، والبصمات، والتوقيع، وبيانات الطلب', async () => {
  await q(`insert into shops (id, slug, name, password_hash, stamp_goal) values ('ap', 'ap', 'بخاري', 'x', 5)`)
  const shop = (await s.getShop('ap'))!
  const o = await s.createOrder(shop, Date.now(), 'INV-9')
  const card = await s.claim((await s.getOrder(o.token))!, 'device-1')
  expect(apple.appleEnabled()).toBe(true)

  const files = unzipSync(await apple.buildPass(card.id))
  expect(Object.keys(files).sort()).toEqual(
    ['icon.png', 'icon@2x.png', 'logo.png', 'logo@2x.png', 'manifest.json', 'pass.json', 'signature'])
  const manifest = JSON.parse(new TextDecoder().decode(files['manifest.json']))
  for (const [name, sha] of Object.entries(manifest)) expect(createHash('sha1').update(files[name]).digest('hex')).toBe(sha)

  const pass = JSON.parse(new TextDecoder().decode(files['pass.json']))
  expect(pass).toMatchObject({ passTypeIdentifier: 'pass.test.rinn', teamIdentifier: 'TEAM123456', serialNumber: card.id,
    organizationName: 'بخاري', webServiceURL: 'https://example.test/api/apple', authenticationToken: apple.passAuth(card.id) })
  expect(pass.storeCard.primaryFields[0]).toMatchObject({ label: 'رقم الطلب', value: 'INV-9' })
  expect(pass.storeCard.secondaryFields.map((f: any) => f.value)).toEqual(['قيد التحضير', '0 من 5'])
  expect(pass.barcodes[0].message).toBe(card.token)

  // التوقيع: PKCS#7 بشهادة البطاقة وشهادة أبل الوسيطة، وبصمة manifest.json
  const der = forge.util.binary.raw.encode(files.signature)
  const p7 = forge.pkcs7.messageFromAsn1(forge.asn1.fromDer(der)) as any
  expect(p7.certificates.map((c: any) => c.subject.getField('CN').value))
    .toEqual(['test', 'Apple Worldwide Developer Relations Certification Authority'])
  expect(apple.validAuth(`ApplePass ${apple.passAuth(card.id)}`, card.id)).toBe(true)
  expect(apple.validAuth('ApplePass wrong', card.id)).toBe(false)

  // بلا موقع لا توجد locations، ومع الموقع تظهر رسالة الترحيب
  expect(pass.locations).toBeUndefined()
  await s.setPlace('ap', { lat: 24.7, lng: 46.6, welcome: null })
  const near = JSON.parse(new TextDecoder().decode(unzipSync(await apple.buildPass(card.id))['pass.json']))
  expect(near.locations).toEqual([{ latitude: 24.7, longitude: 46.6, relevantText: 'أهلًا بك في بخاري 👋' }])
  expect(near.maxDistance).toBe(150)
})
