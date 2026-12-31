import { beforeAll, expect, test } from 'vitest'
process.env.LOCAL_DB = ':memory:'
const { q } = await import('../lib/db')
const s = await import('../lib/store')
const auth = await import('../lib/auth')
const { validEndpoint } = await import('../lib/webpush')

let shop: S, other: S
type S = NonNullable<Awaited<ReturnType<typeof s.getShop>>>
const make = async (slug: string) => {
  await q(`insert into shops (id, slug, name, password_hash, stamp_goal, loyalty) values (?1, ?1, ?1, 'x', 2, 1)`, [slug])
  return (await s.getShop(slug))!
}
beforeAll(async () => { shop = await make('a'); other = await make('b') })

test('الترقيم متسلسل بلا تكرار حتى مع الطلبات المتزامنة', async () => {
  const at = Date.parse('2026-01-10T12:00:00Z')
  const made = await Promise.all(Array.from({ length: 25 }, () => s.createOrder(shop, at)))
  expect(made.map((o) => o.number).sort((a, b) => a - b)).toEqual(Array.from({ length: 25 }, (_, i) => i + 1))
  expect(new Set(made.map((o) => o.token)).size).toBe(25)
})

test('اليوم يبدأ 5 فجرًا بتوقيت الرياض وليس عند منتصف الليل', async () => {
  const id = await make('day')
  const at = (t: string) => s.createOrder(id, Date.parse(`2026-02-${t}+03:00`))
  expect((await at('01T23:50:00')).number).toBe(1)
  expect((await at('02T00:10:00')).number).toBe(2)
  expect((await at('02T04:59:00')).number).toBe(3)
  expect(await at('02T05:00:00')).toMatchObject({ number: 1, business_day: '2026-02-02' })
})

test('طلبات الأمس تختفي من الشاشة وتنتهي صفحتها', async () => {
  const old = await s.createOrder(other, Date.now() - 3 * 864e5)
  expect((await s.getOrder(old.token))!.status).toBe('expired')
  expect(await s.listBoard(other)).toEqual([])
  expect(await s.act(other.id, old.id, 'ready')).toBe(false)
})

test('دورة كاملة: ربط، جاهز، استلام، ختم واحد، ثم مكافأة', async () => {
  const id = await make('flow')
  for (let i = 1; i <= 2; i++) {
    const { id: oid, token } = await s.createOrder(id)
    await s.claim((await s.getOrder(token))!, 'phone')
    expect(await s.act(id.id, oid, 'pickup')).toBe(false)
    expect(await s.act(id.id, oid, 'ready')).toBe(true)
    expect(await s.act(id.id, oid, 'ready')).toBe(false)
    const done = await Promise.all([s.act(id.id, oid, 'pickup'), s.act(id.id, oid, 'pickup')])
    expect(done.filter(Boolean)).toHaveLength(1)
    expect((await s.cardForDevice(id.id, 'phone'))!.stamps).toBe(i)
  }
  const o = await s.createOrder(id)
  await s.claim((await s.getOrder(o.token))!, 'phone')
  expect(await s.act(id.id, o.id, 'redeem')).toBe(true)
  expect(await s.act(id.id, o.id, 'redeem')).toBe(false)
  expect((await s.cardForDevice(id.id, 'phone'))!.stamps).toBe(0)
})

test('أول جوال يمسح الرمز هو صاحب الطلب', async () => {
  const o = await s.createOrder(shop)
  const first = (await s.claim((await s.getOrder(o.token))!, 'one'))!
  await s.claim((await s.getOrder(o.token))!, 'two')
  expect((await s.getOrder(o.token))!.card_id).toBe(first.id)
})

test('محل لا يستطيع لمس طلبات محل آخر أو بطاقاته', async () => {
  const o = await s.createOrder(shop)
  for (const a of ['ready', 'cancel'] as const) expect(await s.act(other.id, o.id, a)).toBe(false)
  const theirs = await s.createOrder(other)
  const card = (await s.claim((await s.getOrder(theirs.token))!, 'x'))!
  expect(await s.linkCard(shop.id, o.id, card.token)).toBe(false)
})

test('الجلسة المزورة أو المنتهية مرفوضة', () => {
  const good = auth.makeSession('id1', 'st')
  expect(auth.readSession(good)).toEqual({ id: 'id1', stamp: 'st' })
  expect(auth.readSession(good.replace('id1', 'id2'))).toBeNull()
  expect(auth.readSession(good, Date.now() + 40 * 864e5)).toBeNull()
  expect(auth.readSession(undefined)).toBeNull()
})

test('مفتاح البطاقة لا يمكن تزويره', () => {
  const k = auth.cardKey('c1')
  expect(auth.readCardKey(k)).toBe('c1')
  expect(auth.readCardKey(k.replace('c1', 'c2'))).toBeNull()
})

test('المفاتيح المشتقة ثابتة وصالحة لإرسال التنبيهات', async () => {
  const { vapidKeys } = await import('../lib/keys')
  const { generateRequestDetails, generateVAPIDKeys } = await import('web-push')
  const keys = vapidKeys()
  expect(vapidKeys()).toEqual(keys)
  const details = await generateRequestDetails(
    { endpoint: 'https://fcm.googleapis.com/x', keys: { p256dh: generateVAPIDKeys().publicKey, auth: 'AAAAAAAAAAAAAAAAAAAAAA' } },
    'hi', { vapidDetails: { subject: 'https://x.com', ...keys } })
  expect(details.headers.Authorization).toContain(keys.publicKey)
})

test('عناوين التنبيه من خدمات المتصفحات فقط', () => {
  expect(validEndpoint('https://fcm.googleapis.com/fcm/send/x')).toBe(true)
  for (const bad of ['http://fcm.googleapis.com/x', 'https://127.0.0.1/', 'https://fcm.googleapis.com.evil.com/', 5])
    expect(validEndpoint(bad)).toBe(false)
})

test('رقم الفاتورة يظهر بدل الرقم الآلي، والفارغ يبقى آليًا', async () => {
  const id = await make('inv')
  expect(s.cleanInvoice('  ')).toBe(null)
  expect(s.cleanInvoice('١٢٣')).toBe('123')
  expect(s.cleanInvoice('INV-77')).toBe('INV-77')
  expect(s.cleanInvoice('a b')).toBe(undefined)
  expect(s.cleanInvoice('x'.repeat(21))).toBe(undefined)
  const auto = await s.createOrder(id)
  const inv = await s.createOrder(id, Date.now(), 'INV-77')
  expect(auto.label).toBe(String(auto.number))
  expect(inv.label).toBe('INV-77')
  expect((await s.getOrder(inv.token))!.label).toBe('INV-77')
  expect((await s.listBoard(id)).map((o) => o.label)).toEqual([auto.label, 'INV-77'])
})

test('الطلب المستلم يخرج من الرئيسية إلى الأرشيف ولا يعود للانتظار', async () => {
  const id = await make('done')
  const o = await s.createOrder(id, Date.now(), '501')
  expect(await s.act(id.id, o.id, 'ready')).toBe(true)
  expect(await s.act(id.id, o.id, 'pickup')).toBe(true)
  expect(await s.listBoard(id)).toEqual([])
  const [row] = await s.listArchive(id.id, 1)
  expect(row).toMatchObject({ label: '501', status: 'picked_up' })
  expect(row.picked_at).toBeGreaterThanOrEqual(row.ready_at!)
  expect((await s.getOrder(o.token))!.status).toBe('picked_up')
  expect(await s.act(id.id, o.id, 'pickup')).toBe(false)
  // الحذف من الأرشيف: للمنتهي فقط، ولمحله فقط
  const live = await s.createOrder(id, Date.now())
  expect(await s.deleteArchived(id.id, live.id)).toBe(false)
  expect(await s.deleteArchived('other-shop', o.id)).toBe(false)
  expect(await s.deleteArchived(id.id, o.id)).toBe(true)
  expect(await s.listArchive(id.id, 1)).toEqual([])
  expect((await s.listBoard(id)).length).toBe(1)
  expect(await s.getOrder(o.token)).toBeNull()
  // حذف كل الملغاة دفعة واحدة: الملغى فقط، وفي الفترة فقط، والحي والمُسلَّم يبقيان
  const c1 = await s.createOrder(id, Date.now()), c2 = await s.createOrder(id, Date.now()), d1 = await s.createOrder(id, Date.now())
  const old = await s.createOrder(id, Date.now() - 3 * 864e5)
  for (const x of [c1, c2, old]) await s.act(id.id, x.id, 'cancel')
  await s.act(id.id, d1.id, 'ready'); await s.act(id.id, d1.id, 'pickup')
  expect(await s.deleteCancelled(id.id, 1)).toBe(2)
  expect((await s.listArchive(id.id, 7)).map((r) => r.status).sort()).toEqual(['cancelled', 'picked_up'])
  expect((await s.listBoard(id)).length).toBe(1)
})

test('رقم الطلب لا يكون له طلبان قائمان معًا، ويعود متاحًا بعد التسليم', async () => {
  const d = await make('dup'), e = await make('dup2'), at = Date.now()
  const tries = await Promise.allSettled(Array.from({ length: 6 }, () => s.createOrder(d, at, 'F-77')))
  const ok = tries.filter((t) => t.status === 'fulfilled')
  expect(ok.length).toBe(1)
  expect(tries.filter((t) => t.status === 'rejected').every((t) => (t as PromiseRejectedResult).reason instanceof s.DuplicateInvoice)).toBe(true)
  expect(await s.invoiceLive(d.id, 'F-77')).toBe(true)
  // محل آخر لا يتأثر
  expect((await s.createOrder(e, at, 'F-77')).label).toBe('F-77')
  const first = (ok[0] as PromiseFulfilledResult<{ id: string }>).value
  await s.act(d.id, first.id, 'ready')
  await expect(s.createOrder(d, at, 'F-77')).rejects.toBeInstanceOf(s.DuplicateInvoice)
  await s.act(d.id, first.id, 'pickup')
  expect(await s.invoiceLive(d.id, 'F-77')).toBe(false)
  expect((await s.createOrder(d, at, 'F-77')).label).toBe('F-77')
})

test('التسلسل الآلي: التالي بعد آخر رقم أُدخل، ويحافظ على البادئة والأصفار', async () => {
  const n = await import('../lib/numbering')
  expect(n.nextInvoice('1045')).toBe('1046')
  expect(n.nextInvoice('A-009')).toBe('A-010')
  expect(n.nextInvoice('99')).toBe('100')
  expect(n.nextInvoice('INV')).toBe('')
  expect(n.nextInvoice('9'.repeat(20))).toBe('')
  const d = await make('seq'), at = Date.now()
  expect(await n.seqOn(d.id)).toBe(false)
  expect(await n.suggestInvoice(d.id)).toBe('')
  await n.setSeq(d.id, true)
  expect(await n.seqOn(d.id)).toBe(true)
  await s.createOrder(d, at, '500')
  expect(await n.suggestInvoice(d.id)).toBe('501')
  await s.createOrder(d, at + 1, '720') // عدّل الرقم: يكمل مما كتب
  expect(await n.suggestInvoice(d.id)).toBe('721')
  await n.setSeq(d.id, false)
  expect(await n.seqOn(d.id)).toBe(false)
})

test('رمز العميل الثابت: واحد لكل جوال، يصلح في كل المحلات، وبطاقة لكل منشأة', async () => {
  const a = await make('cc1'), b = await make('cc2'), at = Date.now()
  const me = await s.customerFor('dev-x', at)
  expect((await s.customerFor('dev-x', at + 5)).code).toBe(me.code) // ثابت لا يتغير
  expect((await s.customerFor('dev-y', at)).code).not.toBe(me.code)
  const o1 = await s.createOrder(a, at, 'C-1'), o2 = await s.createOrder(b, at, 'C-1')
  expect(await s.linkCustomer(a.id, o1.id, 'no-such-code')).toBe(false)
  expect(await s.linkCustomer(a.id, o2.id, me.code)).toBe(false) // طلب محل آخر
  expect(await s.linkCustomer(a.id, o1.id, me.code)).toBe(true)
  expect(await s.linkCustomer(b.id, o2.id, me.code)).toBe(true)
  const cards = await q<{ shop_id: string }>(`select shop_id from cards where device_id = 'dev-x' order by shop_id`)
  expect(cards.map((c) => c.shop_id)).toEqual([a.id, b.id].sort())
  expect((await s.liveOrders('dev-x')).map((o) => o.shop).sort()).toEqual(['cc1', 'cc2'])
  // مسح ثانٍ في المحل نفسه يستخدم البطاقة نفسها
  await s.act(a.id, o1.id, 'ready'); await s.act(a.id, o1.id, 'pickup')
  const o3 = await s.createOrder(a, at + 9, 'C-2')
  expect(await s.linkCustomer(a.id, o3.id, me.code)).toBe(true)
  expect((await q(`select 1 from cards where device_id = 'dev-x'`)).length).toBe(2)
  expect((await s.liveOrders('dev-x')).length).toBe(2)
})

test('إحصائيات العملاء: الاستخدامات والمحلات والعميل المميز، بلا هوية الجوال', async () => {
  const c = await import('../lib/customers')
  const a = await make('cs1'), b = await make('cs2'), at = Date.now()
  const me = await s.customerFor('dev-stat', at)
  for (const [shop, inv] of [[a, 'S1'], [a, 'S2'], [b, 'S3']] as const) {
    const o = await s.createOrder(shop, at, inv)
    expect(await s.linkCustomer(shop.id, o.id, me.code)).toBe(true)
    await s.act(shop.id, o.id, 'ready'); await s.act(shop.id, o.id, 'pickup')
  }
  const x = await s.createOrder(a, at, 'S4'); await s.linkCustomer(a.id, x.id, me.code); await s.act(a.id, x.id, 'cancel')
  expect(await c.usesOf('dev-stat')).toBe(3) // الملغى لا يُحسب
  expect(c.cleanVip('3')).toBe(3); expect(c.cleanVip(-1)).toBeNull(); expect(c.cleanVip('')).toBe(0)
  await c.setVipUses(3)
  const st = await c.customerStats(at + 1000)
  const row = st.list.find((r) => r.uses === 3 && r.places.some((p) => p.name === 'cs1'))!
  expect(row).toMatchObject({ uses: 3, shops: 2, vip: true })
  expect(row.places).toEqual([{ name: 'cs1', n: 2 }, { name: 'cs2', n: 1 }])
  expect(JSON.stringify(st)).not.toContain('dev-stat')
  expect(JSON.stringify(st)).not.toContain(me.code)
  expect(st.totals.vips).toBeGreaterThanOrEqual(1)
  await c.setVipUses(0)
  expect((await c.customerStats(at + 1000)).totals.vips).toBe(0)
})

test('تسجيل العميل برقم جواله: يُحفظ الرقم ولا يتغير الرمز', async () => {
  expect(s.cleanMobile('0551234567')).toBe('0551234567')
  expect(s.cleanMobile('٠٥٥ ١٢٣ ٤٥٦٧')).toBe('0551234567')
  expect(s.cleanMobile('+966551234567')).toBe('+966551234567')
  expect(s.cleanMobile('12345')).toBeNull()
  expect(s.cleanMobile('abc')).toBeNull()
  expect(await s.getCustomer('dev-ph')).toBeNull()
  const a = await s.customerFor('dev-ph', Date.now(), '0551234567')
  expect(a.phone).toBe('0551234567')
  const b = await s.customerFor('dev-ph') // بلا رقم لا يمسح الرقم المحفوظ
  expect(b).toMatchObject({ code: a.code, phone: '0551234567' })
  const c = await import('../lib/customers')
  const sh = await make('ph1'), o = await s.createOrder(sh, Date.now(), 'P1')
  await s.linkCustomer(sh.id, o.id, a.code)
  const hidden = await c.customerStats(Date.now() + 1000), shown = await c.customerStats(Date.now() + 1000, true)
  expect(JSON.stringify(hidden)).not.toContain('0551234567') // المشغّل لا يرى الأرقام
  expect(JSON.stringify(shown)).toContain('0551234567')
})

test('رنّة الاتصال: صيغة الرقم والإعدادات، ولا اتصال بلا أسرار المزود', async () => {
  const r = await import('../lib/ring')
  expect(r.e164('0551234567')).toBe('+966551234567')
  expect(r.e164('966551234567')).toBe('+966551234567')
  expect(r.e164('+966551234567')).toBe('+966551234567')
  expect(r.e164('12345')).toBeNull(); expect(r.e164(null)).toBeNull()
  expect(await r.ringSettings()).toEqual({ on: false, seconds: 10 })
  expect(r.cleanRing({ on: true, seconds: 4 })).toBeNull()
  expect(r.cleanRing({ on: true, seconds: 31 })).toBeNull()
  await r.saveRing(r.cleanRing({ on: true, seconds: 8 })!)
  expect(await r.ringSettings()).toEqual({ on: true, seconds: 8 })
  expect(r.ringConfigured()).toBe(false)
  expect((await r.ring('0551234567', 8)).ok).toBe(false) // بلا أسرار: لا يُرسل شيء
  expect((await r.ringLog()).total).toBe(0)
  await r.saveRing({ on: false, seconds: 10 })
})
