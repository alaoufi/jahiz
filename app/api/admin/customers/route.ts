import { can, currentAdmin } from '@/lib/admin'
import { cleanVip, setVipUses } from '@/lib/customers'
import { body, fail } from '@/lib/http'

/** حد العميل المميز (عدد الاستخدامات): للمشرف فقط. 0 يوقفه */
export async function POST(req: Request) {
  if (!can(await currentAdmin(), 'subs')) return fail(403, 'هذا الإعداد للمشرف فقط.')
  const vip = cleanVip((await body(req)).vip)
  if (vip === null) return fail(400, 'عدد الاستخدامات: رقم صحيح من 0 إلى 10000.')
  await setVipUses(vip)
  return Response.json({ vip })
}
