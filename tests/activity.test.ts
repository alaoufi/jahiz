import { generateKeyPairSync } from 'node:crypto'
import { expect, test, vi } from 'vitest'
process.env.LOCAL_DB = ':memory:'
process.env.APPLE_TEAM_ID = 'TEAM123456'; process.env.APNS_KEY_ID = 'KEY1234567'
process.env.APNS_KEY = generateKeyPairSync('ec', { namedCurve: 'prime256v1' }).privateKey.export({ type: 'pkcs8', format: 'pem' }) as string
process.env.APP_URL = 'https://example.test'
const { q } = await import('../lib/db')
const s = await import('../lib/store')
const { saveApns } = await import('../lib/apns')
const a = await import('../lib/activity')
const { syncCustomer } = await import('../lib/notify')

test('البطاقة الحية: تتحول إلى جاهز، ولا ترنّ مرتين، وتنتهي عند الاستلام', async () => {
  const calls: { h: Record<string, string>; aps: Record<string, unknown> }[] = []
  vi.stubGlobal('fetch', async (_: string, init: RequestInit) => {
    calls.push({ h: init.headers as Record<string, string>, aps: JSON.parse(String(init.body)).aps })
    return new Response('', { status: 200 })
  })
  await q(`insert into shops (id, slug, name, password_hash) values ('s1','s1','مطعم','x')`)
  const shop = (await s.getShop('s1'))!
  const me = await s.customerFor('dev-ios', Date.now(), '0551234567')
  const o = await s.createOrder(shop, Date.now(), '145'); await s.linkCustomer(shop.id, o.id, me.code)
  await a.saveActivity('old', { token: 'aa'.repeat(32), clip: true, sandbox: false }, Date.now() - 13 * 3600_000)
  await a.saveActivity(o.id, { token: 'ab'.repeat(80), clip: true, sandbox: false })
  expect(await a.getActivity('old')).toBeNull()

  // بلا إذن إشعارات: البطاقة نفسها ترنّ
  await s.act(shop.id, o.id, 'ready'); await syncCustomer(o.id, true)
  expect(calls).toHaveLength(1)
  expect(calls[0].h['apns-topic']).toBe('me.alaoufi.rinn.Clip.push-type.liveactivity')
  expect(calls[0].h['apns-push-type']).toBe('liveactivity')
  expect(calls[0].aps).toMatchObject({ event: 'update', 'content-state': { status: 'ready', text: 'طلبك جاهز' }, alert: { sound: 'rinn.wav' } })

  // مع الإذن: الإشعار يرنّ، والبطاقة تتغير بصمت
  await saveApns('dev-ios', { token: 'cd'.repeat(32), clip: true, full: true, sandbox: false })
  await s.act(shop.id, o.id, 'remind'); await syncCustomer(o.id, true)
  expect(calls).toHaveLength(3)
  expect(calls[1].aps.sound).toBe('rinn.wav'); expect(calls[2].aps.alert).toBeUndefined()

  // إذن مؤقت فقط: لا يُعتمد عليه، فالبطاقة ترنّ
  await saveApns('dev-ios', { token: 'cd'.repeat(32), clip: true, sandbox: false })
  await s.act(shop.id, o.id, 'remind'); await syncCustomer(o.id, true)
  expect(calls[4].aps.alert).toMatchObject({ sound: 'rinn.wav' })

  await s.act(shop.id, o.id, 'pickup'); await syncCustomer(o.id, false)
  expect(calls[5].aps.event).toBe('end')
  expect(calls[5].aps['dismissal-date']).toBeGreaterThan(calls[5].aps.timestamp as number)
  expect(await a.getActivity(o.id)).toBeNull()
  expect(a.validActivityToken("x'")).toBe(false)
})
