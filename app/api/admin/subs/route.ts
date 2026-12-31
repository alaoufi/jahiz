import { can, currentAdmin, listShops } from '@/lib/admin'
import { body, fail, str } from '@/lib/http'
import { cleanSubsConfig, renewSub, saveSubsConfig, setFree, stopSub, subsConfig } from '@/lib/subs'

/** إدارة الاشتراكات للمشرف: الإعدادات العامة، وتجديد اشتراك محل أو فرع، وجعله مجانيًا، وإيقافه */
export async function POST(req: Request) {
  const me = await currentAdmin()
  if (!can(me, 'subs')) return fail(403, 'الاشتراكات للمشرف فقط.')
  const data = await body(req)
  const shop = str(data.shop, 60)
  if (data.action === 'config') {
    const c = cleanSubsConfig(data)
    if (!c) return fail(400, 'السعر من 0 إلى 100000، وفترة التجربة من 0 إلى 365 يومًا.')
    if (c.on && c.price <= 0) return fail(400, 'حدّد سعر الاشتراك قبل التفعيل.')
    await saveSubsConfig(c)
  } else if (data.action === 'renew') {
    const months = Number(data.months)
    if (!Number.isInteger(months) || months < 1 || months > 36) return fail(400, 'عدد الأشهر من 1 إلى 36.')
    if (!(await renewSub(shop, months, me!.id, await subsConfig()))) return fail(404, 'المحل غير موجود.')
  } else if (data.action === 'free') await setFree(shop, !!data.free)
  else if (data.action === 'stop') await stopSub(shop)
  else return fail(400, 'إجراء غير معروف.')
  return Response.json({ config: await subsConfig(), shops: await listShops() })
}
