import { body, fail, sessionShop } from '@/lib/http'
import { cleanLoyalty, getShop, setLoyalty, setLoyaltyBranches } from '@/lib/store'

/** تفعيل بطاقة الولاء أو إيقافها: عدد الطلبات، والمكافأة، والمدة بالأيام (اختيارية) */
export async function POST(req: Request) {
  const id = await sessionShop()
  const shop = id && (await getShop(id))
  if (!shop) return fail(401, 'سجّل الدخول من جديد.')
  if (shop.org_id) return fail(403, 'هذه الإعدادات تُدار من حساب المنشأة الرئيسية.')
  const data = await body(req)
  const l = cleanLoyalty(data)
  if (!l) return fail(400, 'عدد الطلبات من 1 إلى 20، والمدة من 1 إلى 365 يومًا أو فارغة.')
  await setLoyalty(shop.id, l)
  if (Array.isArray(data.off)) await setLoyaltyBranches(shop.id, data.off.filter((x): x is string => typeof x === 'string').slice(0, 200))
  return Response.json({ loyalty: l })
}
