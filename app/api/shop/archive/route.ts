import { body, fail, isUuid, sessionShop, str } from '@/lib/http'
import { deleteArchived } from '@/lib/store'

/** حذف طلب منتهٍ من أرشيف المحل */
export async function POST(req: Request) {
  const shopId = await sessionShop()
  if (!shopId) return fail(401, 'سجّل الدخول من جديد.')
  const id = str((await body(req)).remove, 60)
  if (!isUuid(id) || !(await deleteArchived(shopId, id))) return fail(404, 'الطلب غير موجود في الأرشيف.')
  return Response.json({ ok: true })
}
