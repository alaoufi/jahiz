import { body, fail, sessionShop } from '@/lib/http'
import { cleanLoyalty, getShop, setLoyalty } from '@/lib/store'

/** تفعيل بطاقة الولاء أو إيقافها: عدد الطلبات، والمكافأة، والمدة بالأيام (اختيارية) */
export async function POST(req: Request) {
  const id = await sessionShop()
  const shop = id && (await getShop(id))
  if (!shop) return fail(401, 'سجّل الدخول من جديد.')
  const l = cleanLoyalty(await body(req))
  if (!l) return fail(400, 'عدد الطلبات من 1 إلى 20، والمدة من 1 إلى 365 يومًا أو فارغة.')
  await setLoyalty(shop.id, l)
  return Response.json({ loyalty: l })
}
