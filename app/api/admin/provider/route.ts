import { can, currentAdmin } from '@/lib/admin'
import { body, fail } from '@/lib/http'
import { cleanPhone, setProviderPhone } from '@/lib/provider'

/** رقم تواصل مقدم الخدمة الذي يراه العملاء: للمشرف فقط */
export async function POST(req: Request) {
  if (!can(await currentAdmin(), 'subs')) return fail(403, 'هذا الإعداد للمشرف فقط.')
  const phone = cleanPhone((await body(req)).phone)
  if (phone === null) return fail(400, 'رقم الجوال: أرقام فقط، من 6 إلى 20 خانة، ويجوز أن يبدأ بـ +.')
  await setProviderPhone(phone)
  return Response.json({ phone })
}
