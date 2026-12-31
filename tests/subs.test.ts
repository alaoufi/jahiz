import { expect, test } from 'vitest'
process.env.LOCAL_DB = ':memory:'
const { q } = await import('../lib/db')
const s = await import('../lib/store')
const subs = await import('../lib/subs')
const DAY = 86_400_000

test('الاشتراكات غير مفعّلة: كل شيء مفتوح ولا حالة للمحل', async () => {
  await q(`insert into shops (id, slug, name, password_hash) values ('s1', 's1', 'مطعم', 'x')`)
  const c = await subs.subsConfig()
  expect(c).toMatchObject({ on: false, price: 0, trialDays: 14 })
  expect(subs.subOf((await s.getShop('s1'))!, c).state).toBe('off')
})

test('التفعيل يبدأ التجربة، ثم تنبيه قبل أسبوع، ثم انتهاء، والتجديد يمدّ', async () => {
  const t0 = 1_800_000_000_000
  expect(subs.cleanSubsConfig({ on: true, price: -1, trialDays: 14 })).toBeNull()
  await subs.saveSubsConfig(subs.cleanSubsConfig({ on: true, price: 99, trialDays: 14, contact: ' واتساب  0500000000 ' })!, t0)
  const c = await subs.subsConfig()
  expect(c).toMatchObject({ on: true, price: 99, trialDays: 14, contact: 'واتساب 0500000000', startedAt: t0 })
  const shop = (await s.getShop('s1'))!
  expect(subs.subOf(shop, c, t0 + DAY)).toMatchObject({ state: 'trial', plan: 'trial', daysLeft: 13 })
  expect(subs.subOf(shop, c, t0 + 8 * DAY).state).toBe('due')
  expect(subs.subOf(shop, c, t0 + 15 * DAY)).toMatchObject({ state: 'expired', daysLeft: 0 })
  expect(subs.renewText(c)).toBe('جدّد اشتراكك بمبلغ 99 ريال شهريًا. للتجديد: واتساب 0500000000')

  // تجديد بعد الانتهاء يبدأ من الآن، وتجديد قبل الانتهاء يُضاف على الباقي
  const now = t0 + 20 * DAY
  const until = (await subs.renewSub('s1', 1, 'admin-1', c, now))!
  expect(until).toBe(now + 30 * DAY)
  expect(subs.subOf((await s.getShop('s1'))!, c, now + DAY)).toMatchObject({ state: 'active', plan: 'paid' })
  expect(await subs.renewSub('s1', 3, null, c, now + DAY)).toBe(until + 90 * DAY)
  expect((await subs.listPayments('s1')).map((p) => [p.months, p.amount])).toEqual([[3, 297], [1, 99]])

  // إعادة حفظ الإعدادات لا تعيد بدء التجربة
  await subs.saveSubsConfig({ on: true, price: 120, trialDays: 30, contact: '' }, t0 + 40 * DAY)
  expect((await subs.subsConfig()).startedAt).toBe(t0)
})

test('كل فرع له اشتراكه، والمجاني لا ينتهي، والإيقاف لا يحذف شيئًا', async () => {
  const c = await subs.subsConfig()
  await q(`insert into shops (id, slug, name, password_hash, org_id) values ('s1b', 's1b', 'فرع', 'x', 's1')`)
  const now = c.startedAt + 100 * DAY
  expect(subs.subOf((await s.getShop('s1b'))!, c, now).state).toBe('expired') // الفرع لا يرث اشتراك المنشأة
  expect(subs.subOf((await s.getShop('s1'))!, c, now).state).toBe('active')
  await subs.setFree('s1b', true)
  expect(subs.subOf((await s.getShop('s1b'))!, c, now + 999 * DAY).state).toBe('free')
  await subs.setFree('s1b', false)
  await subs.startTrial('s1b', c, now)
  expect(subs.subOf((await s.getShop('s1b'))!, c, now + DAY).state).toBe('trial')
  await s.createOrder((await s.getShop('s1'))!, now)
  await subs.stopSub('s1', now)
  expect(subs.subOf((await s.getShop('s1'))!, c, now + 1).state).toBe('expired')
  expect((await q(`select count(*) as n from orders where shop_id = 's1'`))[0].n).toBe(1)
  const st = await subs.platformStats(now + 1)
  expect(st).toMatchObject({ revenue_all: 396, customers: 0 })
  expect(st.days.length).toBe(14)
})

test('رقم تواصل مقدم الخدمة: تحقق وحفظ وحذف', async () => {
  const p = await import('../lib/provider')
  expect(p.cleanPhone(' ٠٥٠ ١٢٣-٤٥٦٧ ')).toBe('0501234567')
  expect(p.cleanPhone('+966 50 123 4567')).toBe('+966501234567')
  expect(p.cleanPhone('call me')).toBeNull()
  expect(p.cleanPhone('')).toBe('')
  expect(await p.providerPhone()).toBe('')
  await p.setProviderPhone('0501234567')
  expect(await p.providerPhone()).toBe('0501234567')
  await p.setProviderPhone('')
  expect(await p.providerPhone()).toBe('')
})
