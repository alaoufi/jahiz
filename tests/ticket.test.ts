import { expect, test } from 'vitest'
process.env.LOCAL_DB = ':memory:'
const { q } = await import('../lib/db')
const s = await import('../lib/store')
const t = await import('../lib/ticket')
const { setSeq } = await import('../lib/numbering')

test('شاشة العميل: رمز جديد لكل عميل، وطلب واحد لكل رمز، والأرقام تتسلسل', async () => {
  await q(`insert into shops (id, slug, name, password_hash) values ('s1','s1','مقهى','x'), ('s2','s2','آخر','x')`)
  const shop = (await s.getShop('s1'))!, now = Date.now()
  // يدوي: لا رمز حتى ينشئ الكاشير طلبًا
  expect(await t.screenState(shop, null, now)).toMatchObject({ token: null, auto: false })
  const made = await s.createOrder(shop, now, '500')
  expect(await t.screenState(shop, null, now)).toMatchObject({ token: made.token, label: '500' })
  await s.claim((await s.getOrder(made.token))!, 'dev-a')
  expect(await t.screenState(shop, made.token, now)).toMatchObject({ token: null, taken: '500' })

  await setSeq('s1', true)
  const one = (await t.screenState(shop, null, now)).token!
  expect((await t.screenState(shop, one, now)).token).toBe(one) // ثابت حتى يُمسح
  expect((await t.screenState((await s.getShop('s2'))!, one, now)).token).not.toBe(one)
  expect(await s.getOrder(one)).toBeNull() // فتح الرابط وحده لا ينشئ طلبًا
  // مسحان معًا: طلب واحد فقط
  expect((await Promise.all([t.useTicket(one, now), t.useTicket(one, now)])).filter(Boolean)).toHaveLength(1)
  expect((await s.getOrder(one))!.label).toBe('501')
  await s.claim((await s.getOrder(one))!, 'dev-b')
  const after = await t.screenState(shop, one, now)
  expect(after.taken).toBe('501'); expect(after.token).not.toBe(one)
  // الرقم التالي محجوز: يتخطاه
  await s.claim((await s.getOrder((await s.createOrder(shop, now - 5, '502')).token))!, 'dev-c')
  expect(await t.useTicket(after.token!, now)).toBe(true)
  expect((await s.getOrder(after.token!))!.label).toBe('503')
  // رمز قديم أو مجهول
  const old = await t.newTicket('s1', now - 31 * 60_000)
  expect(await t.useTicket(old, now)).toBe(false); expect(await t.useTicket('nope', now)).toBe(false)
})
