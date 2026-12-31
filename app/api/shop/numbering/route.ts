import { body, fail, sessionShop } from '@/lib/http'
import { setSeq } from '@/lib/numbering'

/** تفعيل أو إيقاف التسلسل الآلي لرقم الطلب في هذا المحل */
export async function POST(req: Request) {
  const id = await sessionShop()
  if (!id) return fail(401, 'سجّل الدخول من جديد.')
  const on = (await body(req)).on === true
  await setSeq(id, on)
  return Response.json({ on })
}
