import { body, fail, sessionShop, str } from '@/lib/http'
import { getShop } from '@/lib/store'
import { screenState } from '@/lib/ticket'

/** شاشة العميل تسأل: أي رمز أعرض الآن؟ */
export async function POST(req: Request) {
  const id = await sessionShop()
  const shop = id && (await getShop(id))
  if (!shop) return fail(401, 'سجّل الدخول من جديد.')
  return Response.json(await screenState(shop, str((await body(req)).shown, 64) || null))
}
