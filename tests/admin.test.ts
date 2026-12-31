import { expect, test } from 'vitest'
process.env.LOCAL_DB = ':memory:'
process.env.SESSION_SECRET = 'test-secret-test-secret-test-secret'
const a = await import('../lib/admin')
const auth = await import('../lib/auth')

test('الأدوار: المشرف كل شيء، والمشغّل المحلات فقط', () => {
  const sup = { id: '1', username: 's', name: 'س', role: 'supervisor' as const }
  const op = { id: '2', username: 'o', name: 'ع', role: 'operator' as const }
  expect(['shops', 'categories', 'members'].map((r) => a.can(sup, r as never))).toEqual([true, true, true])
  expect(['shops', 'categories', 'members'].map((r) => a.can(op, r as never))).toEqual([true, false, false])
  expect(a.can(null, 'shops')).toBe(false)
})

test('الأعضاء: إضافة، وتكرار الاسم، ولا يُحذف آخر مشرف', async () => {
  expect(await a.saveAdmin({ username: 'boss', name: 'المدير', role: 'supervisor', password: '12345678' })).toBe(true)
  expect(await a.saveAdmin({ username: 'boss', name: 'آخر', role: 'operator', password: '12345678' })).toBe(false)
  expect(await a.saveAdmin({ username: 'op1', name: 'مشغّل', role: 'operator', password: '12345678' })).toBe(true)
  expect(await a.adminCount()).toBe(2)
  const [boss, op] = [...(await a.listAdmins())].sort((x, y) => x.username.localeCompare(y.username))
  expect(await a.removeAdmin(boss.id)).toBe(false) // آخر مشرف
  expect(await a.saveAdmin({ id: boss.id, username: '', name: 'المدير', role: 'operator' })).toBe(false) // ولا يُنزَّل دوره
  expect(await a.removeAdmin(op.id)).toBe(true)
  expect(a.cleanUsername(' Boss.1 ')).toBe('boss.1')
  expect(a.cleanUsername('ab')).toBeNull()
})

test('جلسة الإدارة: توقيع مستقل وتنتهي', () => {
  const s = auth.makeAdminSession('abc', 'st', 0)
  expect(auth.readAdminSession(s, 1000)).toEqual({ id: 'abc', stamp: 'st' })
  expect(auth.readAdminSession(s, (auth.ADMIN_SECONDS + 1) * 1000)).toBeNull()
  expect(auth.readAdminSession(auth.makeSession('abc', 'st', 0), 1000)).toBeNull() // جلسة محل لا تصلح للإدارة
  expect(auth.pwStamp('hash-1')).not.toBe(auth.pwStamp('hash-2')) // تغيير كلمة المرور ينهي الجلسات
})
