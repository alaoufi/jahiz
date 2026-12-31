import { expect, test } from 'vitest'
process.env.LOCAL_DB = ':memory:'
const { q } = await import('../lib/db')
const s = await import('../lib/store')

async function pickedUp(shop: Awaited<ReturnType<typeof s.getShop>>, device: string) {
  const o = await s.createOrder(shop!, Date.now())
  const order = (await s.getOrder(o.token))!
  const card = (await s.claim(order, device))!
  await s.act(shop!.id, order.id, 'ready')
  await s.act(shop!.id, order.id, 'pickup')
  return { card, order }
}

test('إعدادات الولاء: التحقق', () => {
  expect(s.cleanLoyalty({ on: false })).toEqual({ on: false })
  expect(s.cleanLoyalty({ on: true, goal: 5, reward: ' الطلب السادس  مجاني ', days: 30 }))
    .toEqual({ on: true, goal: 5, reward: 'الطلب السادس مجاني', days: 30 })
  expect(s.cleanLoyalty({ on: true, goal: 5, reward: '', days: '' })).toEqual({ on: true, goal: 5, reward: 'طلب مجاني', days: null })
  expect(s.cleanLoyalty({ on: true, goal: 0 })).toBeNull()
  expect(s.cleanLoyalty({ on: true, goal: 5, days: 999 })).toBeNull()
})

test('الأختام: لا تُضاف إلا إذا فعّلها المحل، والمكافأة بعد العدد المحدد', async () => {
  await q(`insert into shops (id, slug, name, password_hash) values ('ly', 'ly', 'مقهى', 'x')`)
  let shop = await s.getShop('ly')
  const first = await pickedUp(shop, 'd1')
  expect((await s.getCard(first.card.id))!.stamps).toBe(0) // غير مفعّلة
  expect((await s.listBoard(shop!)).every((o) => o.stamps === null)).toBe(true)

  await s.setLoyalty('ly', { on: true, goal: 2, reward: 'قهوة مجانية', days: 30 })
  shop = await s.getShop('ly')
  await pickedUp(shop, 'd1')
  await pickedUp(shop, 'd1')
  expect((await s.getCard(first.card.id))!.stamps).toBe(2)
  // الصرف على طلب مفتوح
  const o = await s.createOrder(shop!, Date.now())
  const order = (await s.getOrder(o.token))!
  await s.claim(order, 'd1')
  expect(await s.act('ly', order.id, 'redeem')).toBe(true)
  expect(await s.getCard(first.card.id)).toMatchObject({ stamps: 0, stamps_since: null })
})

test('الأختام تنتهي بعد المدة ويبدأ العدّ من جديد', async () => {
  await q(`insert into shops (id, slug, name, password_hash, loyalty, stamp_goal, loyalty_days) values ('ex', 'ex', 'مخبز', 'x', 1, 5, 30)`)
  const shop = await s.getShop('ex')
  const { card } = await pickedUp(shop, 'd2')
  await q('update cards set stamps = 3, stamps_since = ?2 where id = ?1', [card.id, Date.now() - 31 * 864e5])
  const c = (await s.getCard(card.id))!
  expect(s.liveStamps(c, 30)).toBe(0)
  await pickedUp(shop, 'd2')
  expect((await s.getCard(card.id))!.stamps).toBe(1)
})

test('الأنشطة والشعار واسم المحل', async () => {
  expect(await s.addCategory('مطعم')).toBe(true)
  expect(await s.addCategory('مطعم')).toBe(false)
  const [cat] = await s.listCategories()
  const png = 'data:image/png;base64,iVBORw0KGgo='
  expect(s.cleanLogo(png)).toBe(png)
  expect(s.cleanLogo('data:image/svg+xml;base64,AAAA')).toBeUndefined()
  await s.setProfile('ly', { name: 'مقهى الورد', category: cat.id, logo: png })
  expect(await s.getShop('ly')).toMatchObject({ name: 'مقهى الورد', category_id: cat.id, has_logo: 1 })
  await s.setProfile('ly', { name: 'مقهى الورد', category: cat.id }) // بلا تغيير الشعار
  expect(await s.getLogo('ly')).toBe(png)
  await s.removeCategory(cat.id)
  expect((await s.getShop('ly'))!.category_id).toBeNull()
})

test('عبارة الجاهزية حسب النشاط', async () => {
  Object.assign(process.env, { APP_URL: 'https://example.test', GOOGLE_WALLET_ISSUER_ID: '123' })
  const { statusText } = await import('../lib/message')
  const { googleObject } = await import('../lib/google-wallet')
  await s.addCategory('حلاق', 'تفضل، جاء دورك')
  const cat = (await s.listCategories()).find((c) => c.name === 'حلاق')!
  await q(`insert into shops (id, slug, name, password_hash) values ('br', 'br', 'صالون', 'x')`)
  await s.setProfile('br', { name: 'صالون', category: cat.id })
  const o = await s.createOrder((await s.getShop('br'))!, Date.now(), 'B3')
  const order = (await s.getOrder(o.token))!
  const card = (await s.claim(order, 'd3'))!
  await s.act('br', order.id, 'ready')
  expect(statusText((await s.getOrder(o.token))!)).toBe('تفضل، جاء دورك (رقم B3)')
  expect((await googleObject(card.id)).header.defaultValue.value).toBe('تفضل، جاء دورك ✅')
  await s.setProfile('br', { name: 'صالون', category: cat.id, ready: 'حان موعدك' })
  expect(statusText((await s.getOrder(o.token))!)).toBe('حان موعدك (رقم B3)')
  await s.setProfile('br', { name: 'صالون', category: cat.id })
  await s.setReadyText(cat.id, null)
  expect(statusText((await s.getOrder(o.token))!)).toBe('طلبك جاهز (رقم B3)')
})

test('رسالة اكتمال الطلب: يكتبها المحل، والافتراضية شكر باسمه', async () => {
  const { thanksText } = await import('../lib/message')
  await q(`insert into shops (id, slug, name, password_hash) values ('th', 'th', 'مطعم الريف', 'x')`)
  const o = await s.createOrder((await s.getShop('th'))!, Date.now())
  expect(thanksText((await s.getOrder(o.token))!)).toBe('نشكر لكم اختياركم مطعم الريف')
  await s.setProfile('th', { name: 'مطعم الريف', category: null, thanks: 'بالعافية، ننتظر زيارتكم القادمة' })
  expect(thanksText((await s.getOrder(o.token))!)).toBe('بالعافية، ننتظر زيارتكم القادمة')
  expect((await s.getShop('th'))!.thanks).toBe('بالعافية، ننتظر زيارتكم القادمة')
})
