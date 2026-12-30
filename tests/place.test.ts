import { expect, test } from 'vitest'
process.env.LOCAL_DB = ':memory:'
const { q } = await import('../lib/db')
const s = await import('../lib/store')
const { parseCoords } = await import('../app/shop/board')

test('موقع المحل: التحقق والحفظ والحذف', async () => {
  expect(s.cleanPlace({ lat: 24.7136, lng: 46.6753, welcome: '  حيّاك   الله ' })).toEqual({ lat: 24.7136, lng: 46.6753, welcome: 'حيّاك الله' })
  expect(s.cleanPlace({ lat: null, lng: null })).toEqual({ lat: null, lng: null, welcome: null })
  expect(s.cleanPlace({ lat: 99, lng: 46 })).toBeNull()
  expect(s.cleanPlace({ lat: 'x', lng: 46 })).toBeNull()
  expect(s.cleanPlace({ lat: 0, lng: 0 })).toBeNull()

  await q(`insert into shops (id, slug, name, password_hash) values ('pl', 'pl', 'كافيه', 'x')`)
  await s.setPlace('pl', { lat: 24.5, lng: 46.5, welcome: null })
  expect(await s.getShop('pl')).toMatchObject({ lat: 24.5, lng: 46.5, welcome: null })
  await s.setPlace('pl', { lat: null, lng: null, welcome: null })
  expect((await s.getShop('pl'))!.lat).toBeNull()
})

test('قراءة الإحداثيات من روابط خرائط قوقل', () => {
  expect(parseCoords('https://www.google.com/maps/place/x/@24.7136,46.6753,17z')).toEqual([24.7136, 46.6753])
  expect(parseCoords('https://maps.google.com/?q=24.71,46.67')).toEqual([24.71, 46.67])
  expect(parseCoords('24.7136, 46.6753')).toEqual([24.7136, 46.6753])
  expect(parseCoords('https://maps.app.goo.gl/abc')).toBeNull()
})

test('قبل تطبيق ترحيل الموقع: المحل والبطاقة يعملان دون خانات الموقع', async () => {
  await q(`insert into shops (id, slug, name, password_hash) values ('old', 'old', 'قديم', 'x')`)
  await q(`alter table shops drop column welcome`)
  expect(await s.getShop('old')).toMatchObject({ name: 'قديم', lat: null, welcome: null })
})
