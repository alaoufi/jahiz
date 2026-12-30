import { expect, test } from 'vitest'
process.env.LOCAL_DB = ':memory:'
const { q } = await import('../lib/db')
const s = await import('../lib/store')

test('التقييم: بعد الاستلام فقط، ومرة واحدة، ويظهر في شاشة المحل', async () => {
  await q(`insert into shops (id, slug, name, password_hash) values ('rt', 'rt', 'مطعم', 'x')`)
  const shop = (await s.getShop('rt'))!
  const o = await s.createOrder(shop, Date.now())
  const order = (await s.getOrder(o.token))!
  expect(await s.rateOrder(order.id, 5, null)).toBe(false) // قبل الاستلام
  await q(`update orders set status = 'picked_up', picked_at = ?2 where id = ?1`, [order.id, Date.now()])
  expect(await s.rateOrder(order.id, 4, 'ممتاز')).toBe(true)
  expect(await s.rateOrder(order.id, 1, null)).toBe(false) // مرة واحدة
  expect(await s.getRating(order.id)).toEqual({ stars: 4, note: 'ممتاز' })
  expect((await s.listBoard(shop)).find((b) => b.id === order.id)?.stars).toBe(4)
})

test('بطاقة قوقل مختصرة: الحالة كبيرة، ورابط التقييم بعد الاستلام فقط', async () => {
  Object.assign(process.env, { APP_URL: 'https://example.test', GOOGLE_WALLET_ISSUER_ID: '123' })
  const { googleObject } = await import('../lib/google-wallet')
  await q(`insert into shops (id, slug, name, password_hash) values ('gw', 'gw', 'برجر', 'x')`)
  const shop = (await s.getShop('gw'))!
  const o = await s.createOrder(shop, Date.now(), 'A7')
  const card = await s.claim((await s.getOrder(o.token))!, 'dev-g')
  let g = await googleObject(card.id)
  expect([g.header.defaultValue.value, g.subheader.defaultValue.value]).toEqual(['قيد التحضير', 'طلب رقم A7'])
  expect(g.textModulesData).toEqual([])
  expect(g.linksModuleData.uris).toEqual([])
  const id = (await s.getOrder(o.token))!.id
  await q(`update orders set status = 'ready' where id = ?1`, [id])
  expect((await googleObject(card.id)).header.defaultValue.value).toBe('طلبك جاهز ✅')
  await q(`update orders set status = 'picked_up' where id = ?1`, [id])
  g = await googleObject(card.id)
  expect(g.linksModuleData.uris[0]).toMatchObject({ uri: `https://example.test/o/${o.token}`, description: 'قيّم طلبك (اختياري)' })
})

test('قبل تطبيق ترحيل التقييم: الشاشة تعمل دون نجوم', async () => {
  await q('drop table ratings')
  const shop = (await s.getShop('rt'))!
  expect((await s.listBoard(shop))[0].stars).toBeNull()
  expect(await s.getRating('x')).toBeNull()
})
