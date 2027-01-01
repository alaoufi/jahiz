import { generateKeyPairSync, createECDH, randomBytes } from 'node:crypto'
import { expect, test, vi } from 'vitest'
process.env.LOCAL_DB = ':memory:'; process.env.APP_URL = 'https://example.test'; void generateKeyPairSync
const { q } = await import('../lib/db')
const s = await import('../lib/store')
const { syncCustomer } = await import('../lib/notify')
test('«سماح» مرة واحدة: محل ثانٍ يربطه برقم جواله فيصله التنبيه بلا مسح', async () => {
  for (const id of ['o1', 'o2']) await q(`insert into shops (id, slug, name, password_hash) values (?1, ?1, ?1, 'x')`, [id])
  const a = (await s.getShop('o1'))!, b = (await s.getShop('o2'))!
  // المحل الأول: مسح وسماح
  const first = await s.createOrder(a, Date.now(), '1')
  const card = (await s.claim((await s.getOrder(first.token))!, 'phone-1'))!
  const k = createECDH('prime256v1'); k.generateKeys()
  await q(`insert into push_subs (endpoint, card_id, p256dh, auth) values ('https://jmt17.google.com/fcm/send/a', ?1, ?2, ?3)`, [card.id, k.getPublicKey('base64url'), randomBytes(16).toString('base64url')])
  await s.customerFor('phone-1', Date.now(), '0551234567')
  // المحل الثاني: الكاشير يكتب الرقم بأي صيغة
  const second = await s.createOrder(b, Date.now(), '1')
  expect(await s.linkPhone('o2', second.id, '0559999999')).toBe(false)
  expect(await s.linkPhone('o2', first.id, '0551234567')).toBe(false) // طلب محل آخر
  expect(await s.linkPhone('o2', second.id, '+966551234567')).toBe(true)
  const row = (await s.listBoard(b)).find((o) => o.id === second.id)!
  expect(row.linked).toBe(1); expect(row.alerts).toBe(1)
  const sent: string[] = []
  vi.stubGlobal('fetch', async (u: string) => { sent.push(String(u)); return new Response('', { status: 201 }) })
  await s.act('o2', second.id, 'ready'); await syncCustomer(second.id, true)
  expect(sent).toEqual(['https://jmt17.google.com/fcm/send/a'])
})
