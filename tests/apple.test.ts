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
  const card = (await s.claim((await s.getOrder(o.token))!, 'device-1'))!
  expect(apple.appleEnabled()).toBe(true)

  const files = unzipSync(await apple.buildPass(card.id))
  expect(Object.keys(files).sort()).toEqual(
    ['icon.png', 'icon@2x.png', 'logo.png', 'logo@2x.png', 'manifest.json', 'pass.json', 'signature'])
  const manifest = JSON.parse(new TextDecoder().decode(files['manifest.json']))
  for (const [name, sha] of Object.entries(manifest)) expect(createHash('sha1').update(files[name]).digest('hex')).toBe(sha)

  const pass = JSON.parse(new TextDecoder().decode(files['pass.json']))
  expect(pass).toMatchObject({ passTypeIdentifier: 'pass.test.rinn', teamIdentifier: 'TEAM123456', serialNumber: card.id,
    organizationName: 'بخاري', webServiceURL: 'https://example.test/api/apple', authenticationToken: apple.passAuth(card.id) })
  expect(pass.storeCard.primaryFields).toEqual([expect.objectContaining({ label: 'طلب رقم INV-9', value: 'قيد التحضير' })])
  expect(pass.storeCard.secondaryFields).toBeUndefined()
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

test('بطاقة العميل الثابتة في محفظة أبل: وجه ثابت، وسطر الطلب يتغير ليظهر الإشعار', async () => {
  await q(`insert into shops (id, slug, name, password_hash) values ('am', 'am', 'مطعم بخاري', 'x')`)
  const shop = (await s.getShop('am'))!
  const me = await s.customerFor('dev-apple', Date.now(), '0551234567')
  const serial = apple.meSerial(me.code)
  expect(apple.isMeSerial(serial)).toBe(true); expect(apple.isMeSerial('11111111-1111-4111-8111-111111111111')).toBe(false)
  expect((await apple.meBySerial(serial))?.device_id).toBe('dev-apple')
  expect(await apple.meBySerial('me-unknown-code')).toBeNull()

  const read = async () => {
    const files = unzipSync(await apple.buildMePass('dev-apple', me.code))
    expect(Object.keys(files).sort()).toEqual(['icon.png', 'icon@2x.png', 'logo.png', 'logo@2x.png', 'manifest.json', 'pass.json', 'signature'])
    const manifest = JSON.parse(new TextDecoder().decode(files['manifest.json']))
    expect(manifest['pass.json']).toBe(createHash('sha1').update(files['pass.json']).digest('hex'))
    return JSON.parse(new TextDecoder().decode(files['pass.json']))
  }
  const idle = await read()
  expect(idle).toMatchObject({ serialNumber: serial, organizationName: 'رِنّ RINN', authenticationToken: apple.passAuth(serial),
    webServiceURL: 'https://example.test/api/apple', backgroundColor: 'rgb(22, 48, 43)' })
  expect(idle.barcodes[0].message).toBe(me.code) // الرمز نفسه الذي يمسحه الكاشير
  expect(idle.storeCard.primaryFields[0].value).toBe('بطاقة رِنّ')
  expect(idle.storeCard.secondaryFields[0].value).toBe('لا يوجد طلب حالي')

  const o = await s.createOrder(shop, Date.now(), '145'); await s.linkCustomer(shop.id, o.id, me.code)
  const prep = await read()
  await s.act(shop.id, o.id, 'ready')
  const ready = await read()
  await s.act(shop.id, o.id, 'remind')
  const again = await read()
  // الوجه ثابت في كل الحالات
  for (const p of [prep, ready, again]) {
    expect(p.storeCard.primaryFields).toEqual(idle.storeCard.primaryFields)
    expect(p.backgroundColor).toBe(idle.backgroundColor); expect(p.barcodes).toEqual(idle.barcodes)
  }
  const line = (p: { storeCard: { secondaryFields: { label: string; value: string; changeMessage: string }[] } }) => p.storeCard.secondaryFields[0]
  expect(line(ready)).toMatchObject({ label: 'طلب 145 من مطعم بخاري', changeMessage: 'مطعم بخاري، طلب 145: %@' })
  expect(line(ready).value).toContain('جاهز')
  // كل تغيير في الحالة يغيّر النص، وإلا لا يظهر إشعار
  expect(new Set([line(idle).value, line(prep).value, line(ready).value, line(again).value]).size).toBe(4)

  expect((await apple.meBySerial(serial))!.apple_updated).toBe(0)
  await q(`insert into apple_me_regs (device, customer, push_token) values ('lib1', 'dev-apple', 'abcdef0123')`)
  await apple.syncAppleMe('dev-apple')
  expect((await apple.meBySerial(serial))!.apple_updated).toBeGreaterThan(0)
  expect(apple.validAuth(`ApplePass ${apple.passAuth(serial)}`, serial)).toBe(true)
  expect(apple.validAuth(`ApplePass ${apple.passAuth('me-other')}`, serial)).toBe(false)
})

test('خدمة محفظة أبل لبطاقة العميل: تسجيل الجهاز، وقائمة المتغيّر، وتنزيل النسخة الجديدة', async () => {
  const reg = await import('../app/api/apple/v1/devices/[device]/registrations/[passType]/[serial]/route')
  const list = await import('../app/api/apple/v1/devices/[device]/registrations/[passType]/route')
  const pass = await import('../app/api/apple/v1/passes/[passType]/[serial]/route')
  const me = await s.customerFor('dev-ws', Date.now(), '0559998887')
  const serial = apple.meSerial(me.code), auth = { authorization: `ApplePass ${apple.passAuth(serial)}` }
  const P = (extra: object) => ({ params: Promise.resolve({ device: 'iphone-lib-1', passType: 'pass.test.rinn', serial, ...extra }) })
  const post = (headers: Record<string, string>) => reg.POST(new Request('https://x/', { method: 'POST', headers, body: JSON.stringify({ pushToken: 'ab12cd34ef' }) }), P({}))
  expect((await post({})).status).toBe(401) // بلا رمز البطاقة
  expect((await post(auth)).status).toBe(201)
  expect((await post(auth)).status).toBe(200)
  expect((await q(`select push_token from apple_me_regs where customer = 'dev-ws'`)).length).toBe(1)

  const changed = () => list.GET(new Request('https://x/?passesUpdatedSince=0'), P({}) as never)
  expect((await changed()).status).toBe(204) // لم تتغير بعد
  await apple.syncAppleMe('dev-ws')
  const body = await (await changed()).json() as { serialNumbers: string[] }
  expect(body.serialNumbers).toEqual([serial])

  expect((await pass.GET(new Request('https://x/'), P({}) as never)).status).toBe(401)
  const got = await pass.GET(new Request('https://x/', { headers: auth }), P({}) as never)
  expect(got.status).toBe(200); expect(got.headers.get('content-type')).toBe('application/vnd.apple.pkpass')
  const fresh = await pass.GET(new Request('https://x/', { headers: { ...auth, 'if-modified-since': new Date(Date.now() + 5000).toUTCString() } }), P({}) as never)
  expect(fresh.status).toBe(304)

  expect((await reg.DELETE(new Request('https://x/', { method: 'DELETE', headers: auth }), P({}))).status).toBe(200)
  expect((await q(`select 1 from apple_me_regs where customer = 'dev-ws'`)).length).toBe(0)
})
