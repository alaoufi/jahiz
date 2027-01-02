import { generateKeyPairSync, verify } from 'node:crypto'
import { expect, test, vi } from 'vitest'
process.env.LOCAL_DB = ':memory:'
const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' })
process.env.APPLE_TEAM_ID = 'TEAM123456'; process.env.APNS_KEY_ID = 'KEY1234567'
process.env.APNS_KEY = privateKey.export({ type: 'pkcs8', format: 'pem' }) as string
process.env.APP_URL = 'https://example.test'
const { q } = await import('../lib/db')
const s = await import('../lib/store')
const a = await import('../lib/apns')
const { syncCustomer } = await import('../lib/notify')

test('إشعار أبل: توقيع صحيح، وطلب بصوت للجهاز المسجل، وإذن الـ App Clip ينتهي بعد 8 ساعات', async () => {
  const jwt = await a.apnsJwt()
  const [h, b, sig] = jwt.split('.')
  expect(JSON.parse(Buffer.from(h, 'base64url').toString())).toEqual({ alg: 'ES256', kid: 'KEY1234567' })
  expect(JSON.parse(Buffer.from(b, 'base64url').toString()).iss).toBe('TEAM123456')
  expect(verify('sha256', Buffer.from(`${h}.${b}`), { key: publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(sig, 'base64url'))).toBe(true)

  expect(a.validToken('ab'.repeat(32))).toBe(true); expect(a.validToken('xyz')).toBe(false)
  const calls: { url: string; headers: Record<string, string>; body: string }[] = []
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    calls.push({ url: String(url), headers: init.headers as Record<string, string>, body: String(init.body) })
    return new Response('', { status: 200 })
  })
  await q(`insert into shops (id, slug, name, password_hash) values ('s1','s1','مطعم','x')`)
  const shop = (await s.getShop('s1'))!
  const me = await s.customerFor('dev-ios', Date.now(), '0551234567')
  const o = await s.createOrder(shop, Date.now(), '145'); await s.linkCustomer(shop.id, o.id, me.code)
  await s.act(shop.id, o.id, 'ready')
  await syncCustomer(o.id, true)
  expect(calls.length).toBe(0) // لا جهاز مسجل
  await a.saveApns('dev-ios', { token: 'ab'.repeat(32), clip: true, sandbox: false })
  await syncCustomer(o.id, true)
  expect(calls.length).toBe(1)
  expect(calls[0].url).toBe(`https://api.push.apple.com/3/device/${'ab'.repeat(32)}`)
  expect(calls[0].headers['apns-topic']).toBe('me.alaoufi.rinn.Clip')
  expect(calls[0].headers['apns-push-type']).toBe('alert')
  const p = JSON.parse(calls[0].body)
  expect(p.aps.sound).toBe('rinn.wav'); expect(p.aps.alert.body).toContain('مطعم'); expect(p.url).toContain('/o/')
  // التطبيق الكامل على بيئة التجربة
  await a.saveApns('dev-ios', { token: 'cd'.repeat(32), clip: false, sandbox: true })
  await syncCustomer(o.id, true)
  expect(calls[1].url).toContain('api.sandbox.push.apple.com'); expect(calls[1].headers['apns-topic']).toBe('me.alaoufi.rinn')
  const reg = (await a.getApns('dev-ios'))!
  expect(a.apnsLive({ ...reg, clip: true }, reg.at + 7 * 3600_000)).toBe(true)
  expect(a.apnsLive({ ...reg, clip: true }, reg.at + 9 * 3600_000)).toBe(false)
  expect(a.apnsLive({ ...reg, clip: true, full: true }, reg.at + 48 * 3600_000)).toBe(true) // ضغط «السماح»
  expect(a.apnsLive({ ...reg, clip: false }, reg.at + 900 * 3600_000)).toBe(true)
  vi.stubGlobal('fetch', async () => new Response('{"reason":"Unregistered"}', { status: 410 }))
  await syncCustomer(o.id, true)
  expect(await a.getApns('dev-ios')).toBeNull() // الجهاز ألغى التسجيل
})
