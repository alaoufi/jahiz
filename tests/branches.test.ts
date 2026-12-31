import { expect, test } from 'vitest'
process.env.LOCAL_DB = ':memory:'
const { q } = await import('../lib/db')
const s = await import('../lib/store')

test('الفروع: هوية المنشأة وولاؤها، وبطاقة واحدة وأختام مشتركة في كل الفروع', async () => {
  await q(`insert into shops (id, slug, name, password_hash, loyalty, stamp_goal, reward) values ('hq', 'hq', 'بخاري الذهبي', 'x', 1, 3, 'وجبة مجانية')`)
  await q(`insert into shops (id, slug, name, password_hash, org_id) values ('b1', 'b1', 'فرع العليا', 'x', 'hq')`)
  const branch = (await s.getShop('b1'))!
  expect(branch).toMatchObject({ name: 'بخاري الذهبي', branch_name: 'فرع العليا', org: 'hq', org_id: 'hq', loyalty: 1, stamp_goal: 3 })

  // طلب في الفرع ثم طلب في الرئيسي من نفس الجوال: بطاقة واحدة وختمان
  const serve = async (shopId: string) => {
    const shop = (await s.getShop(shopId))!
    const o = await s.createOrder(shop, Date.now())
    const order = (await s.getOrder(o.token))!
    expect(order.shop_name).toBe('بخاري الذهبي')
    const card = (await s.claim(order, 'phone-1'))!
    await s.act(shopId, order.id, 'ready')
    await s.act(shopId, order.id, 'pickup')
    return card
  }
  const c1 = await serve('b1')
  const c2 = await serve('hq')
  expect(c1.id).toBe(c2.id)
  expect(c1.shop_id).toBe('hq')
  expect((await s.getCard(c1.id))!.stamps).toBe(2)

  // الكاشير في الفرع يمسح بطاقة العميل نفسها لطلب جديد
  const o3 = await s.createOrder(branch, Date.now())
  expect(await s.linkCard('b1', (await s.getOrder(o3.token))!.id, c1.token)).toBe(true)
  expect((await s.listBoard(branch)).find((b) => b.label === '2')?.stamps).toBe(2)

  // مواقع كل الفروع لبطاقة أبل، والشعار من المنشأة
  await s.setPlace('b1', { lat: 24.7, lng: 46.6, welcome: null }, Date.now(), 'hq')
  await s.setPlace('hq', { lat: 21.5, lng: 39.2, welcome: 'حيّاك' })
  expect((await s.orgPlaces('hq')).length).toBe(2)
  await q(`update shops set logo = 'data:image/png;base64,AA==' where id = 'hq'`)
  expect(await s.getLogo('b1')).toBe('data:image/png;base64,AA==')
})

test('الولاء لفروع مختارة: الفرع المستثنى لا يضيف ختمًا ولا يعرض الأختام', async () => {
  await q(`insert into shops (id, slug, name, password_hash, loyalty, stamp_goal) values ('o2', 'o2', 'مقهى', 'x', 1, 5)`)
  await q(`insert into shops (id, slug, name, password_hash, org_id) values ('o2b', 'o2b', 'فرع المطار', 'x', 'o2')`)
  await s.setLoyaltyBranches('o2', ['o2b', 'not-mine'])
  expect((await s.orgBranches('o2')).map((b) => [b.name, b.loyalty_off])).toEqual([['مقهى', 0], ['فرع المطار', 1]])
  const shop = (await s.getShop('o2b'))!
  const o = await s.createOrder(shop, Date.now())
  const order = (await s.getOrder(o.token))!
  expect(order.loyalty).toBe(0)
  const card = (await s.claim(order, 'phone-9'))!
  await s.act('o2b', order.id, 'ready'); await s.act('o2b', order.id, 'pickup')
  expect((await s.getCard(card.id))!.stamps).toBe(0)
  expect(await s.listBoard(shop)).toEqual([])
  expect((await s.listArchive('o2b', 1)).length).toBe(1)
})

test('طلبان متزامنان لأخذ الطلب: لا بطاقة يتيمة للجوال الثاني', async () => {
  await q(`insert into shops (id, slug, name, password_hash) values ('rc', 'rc', 'سباق', 'x')`)
  const o = await s.createOrder((await s.getShop('rc'))!, Date.now())
  const order = (await s.getOrder(o.token))!
  const [a, b] = await Promise.all([s.claim(order, 'dev-a'), s.claim(order, 'dev-b')])
  const owner = (await s.getOrder(o.token))!.card_id
  expect([a?.id, b?.id].filter((id) => id === owner).length).toBe(1)
  expect((await q(`select count(*) as n from cards where shop_id = 'rc'`))[0].n).toBe(1)
})

test('الرئيسية للطلبات الحية فقط، والمُسلَّم يذهب للأرشيف مهما كثر', async () => {
  await q(`insert into shops (id, slug, name, password_hash) values ('big', 'big', 'زحمة', 'x')`)
  const shop = (await s.getShop('big'))!
  for (let i = 0; i < 120; i++) {
    const o = await s.createOrder(shop, Date.now())
    await q(`update orders set status = 'picked_up', ready_at = created_at + 300000, picked_at = ?2 where token = ?1`, [o.token, Date.now()])
  }
  await s.createOrder(shop, Date.now())
  expect((await s.listBoard(shop)).map((o) => o.label)).toEqual(['121'])
  expect((await s.listArchive('big', 1)).length).toBe(120)
  const st = await s.shopStats(shop)
  expect(st).toMatchObject({ today: 121, week: 121, delivered: 120, cancelled: 0, prep: 5 })
  expect(st.days.length).toBe(14)
  expect(st.days[13].n).toBe(121)
})
