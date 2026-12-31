import { body, fail, isUuid, sessionShop, str } from '@/lib/http'
import { deleteArchived, deleteCancelled } from '@/lib/store'

/** حذف طلب منتهٍ من أرشيف المحل */
export async function POST(req: Request) {
  const shopId = await sessionShop()
  if (!shopId) return fail(401, 'سجّل الدخول من جديد.')
  const data = await body(req)
  // حذف كل الملغاة في فترة العرض (يوم، 7 أيام، 30 يومًا)
  if (data.cancelled) {
    const days = Number(data.cancelled)
    if (![1, 7, 30].includes(days)) return fail(400, 'فترة غير معروفة.')
    return Response.json({ removed: await deleteCancelled(shopId, days) })
  }
  const id = str(data.remove, 60)
  if (!isUuid(id) || !(await deleteArchived(shopId, id))) return fail(404, 'الطلب غير موجود في الأرشيف.')
  return Response.json({ ok: true })
}
