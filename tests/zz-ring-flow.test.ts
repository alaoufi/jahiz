import { expect, test, vi } from 'vitest'
process.env.LOCAL_DB = ':memory:'
process.env.TWILIO_ACCOUNT_SID = 'ACtest'; process.env.TWILIO_AUTH_TOKEN = 'tok'; process.env.TWILIO_FROM = '+15005550006'
process.env.APP_URL = 'https://example.test'
const { q } = await import('../lib/db')
const s = await import('../lib/store')
const r = await import('../lib/ring')
const { syncCustomer } = await import('../lib/notify')
test('ready rings the registered phone via the provider API', async () => {
  const calls: { url: string; body: string; auth: string }[] = []
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    calls.push({ url: String(url), body: String(init.body), auth: String((init.headers as Record<string, string>).Authorization) })
    return new Response(JSON.stringify({ status: 'queued', sid: 'CA1' }), { status: 201 })
  })
  await q(`insert into shops (id, slug, name, password_hash) values ('s1','s1','محل','x')`)
  const shop = (await s.getShop('s1'))!
  const me = await s.customerFor('dev1', Date.now(), '0551234567')
  const o = await s.createOrder(shop, Date.now(), '7'); await s.linkCustomer(shop.id, o.id, me.code)
  await s.act(shop.id, o.id, 'ready')
  await syncCustomer(o.id, true)
  expect(calls.length).toBe(0) // الخيار متوقف
  await r.saveRing({ on: true, seconds: 8 })
  await syncCustomer(o.id, true)
  const tw = calls.filter((c) => c.url.includes('api.twilio.com'))
  expect(tw.length).toBe(1)
  expect(tw[0].url).toBe('https://api.twilio.com/2010-04-01/Accounts/ACtest/Calls.json')
  const b = new URLSearchParams(tw[0].body)
  expect(b.get('To')).toBe('+966551234567'); expect(b.get('From')).toBe('+15005550006'); expect(b.get('Timeout')).toBe('8')
  expect(b.get('Twiml')).toBe('<Response><Hangup/></Response>')
  expect(tw[0].auth).toBe('Basic ' + btoa('ACtest:tok'))
  expect((await r.ringLog())).toMatchObject({ total: 1, last: { ok: true } })
  await s.act(shop.id, o.id, 'pickup'); await syncCustomer(o.id, true)
  expect(calls.filter((c) => c.url.includes('api.twilio.com')).length).toBe(1) // لا رنّة عند التسليم
  vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ code: 21219, message: 'The number is unverified.' }), { status: 400 }))
  expect(await r.ring('0551234567', 8)).toEqual({ ok: false, text: 'رفض المزود الاتصال: The number is unverified. (رمز 21219)' })
})
