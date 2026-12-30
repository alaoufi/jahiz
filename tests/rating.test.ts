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

test('قبل تطبيق ترحيل التقييم: الشاشة تعمل دون نجوم', async () => {
  await q('drop table ratings')
  const shop = (await s.getShop('rt'))!
  expect((await s.listBoard(shop))[0].stars).toBeNull()
  expect(await s.getRating('x')).toBeNull()
})
