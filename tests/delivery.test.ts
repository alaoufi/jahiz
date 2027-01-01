import { generateKeyPairSync } from 'node:crypto'
import { expect, test, vi } from 'vitest'
process.env.LOCAL_DB = ':memory:'
process.env.APP_URL = 'https://example.test'
process.env.GOOGLE_WALLET_ISSUER_ID = '123'
process.env.GOOGLE_WALLET_SERVICE_ACCOUNT = JSON.stringify({
  client_email: 'a@b.c', private_key: generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs8', format: 'pem' }) })
const { q } = await import('../lib/db')
const s = await import('../lib/store')
const { getDelivery } = await import('../lib/delivery')
const { syncCustomer } = await import('../lib/notify')

test('نتيجة الإرسال تُحفظ لكل قناة: قبول المحفظة، ثم تجاوز حدها اليومي', async () => {
  let quota = false
  const sent: string[] = []
  vi.stubGlobal('fetch', async (url: string) => {
    const u = String(url)
    if (u.includes('oauth2')) return Response.json({ access_token: 't', expires_in: 3600 })
    if (u.includes('.me-') && u.endsWith('/addMessage')) {
      sent.push(u)
      return quota ? Response.json({ error: { errors: [{ reason: 'quotaExceeded' }] } }, { status: 403 }) : Response.json({})
    }
    return Response.json({ hasUsers: true })
  })
  await q(`insert into shops (id, slug, name, password_hash) values ('s1','s1','مطعم','x')`)
  const shop = (await s.getShop('s1'))!
  const me = await s.customerFor('dev-d', Date.now(), '0551234567')
  await q(`update customers set google_saved = 1`)
  const o = await s.createOrder(shop, Date.now(), '1'); await s.linkCustomer(shop.id, o.id, me.code)
  await s.act(shop.id, o.id, 'ready')
  await syncCustomer(o.id, true)
  expect(sent.length).toBe(1)
  expect(await getDelivery('dev-d')).toMatchObject({ kind: 'order', web: [], wallet: 'ok' })
  quota = true
  await syncCustomer(o.id, true)
  expect((await getDelivery('dev-d'))!.wallet).toMatch(/403 quotaExceeded/)
})
