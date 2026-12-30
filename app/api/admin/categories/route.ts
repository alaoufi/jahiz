import { safeEqual } from '@/lib/auth'
import { adminKey } from '@/lib/keys'
import { body, fail, str } from '@/lib/http'
import { addCategory, listCategories, removeCategory } from '@/lib/store'

/** قائمة الأنشطة عامة (يختار منها المحل)، والإضافة والحذف بمفتاح الإدارة */
export async function GET() {
  return Response.json({ categories: await listCategories() })
}

export async function POST(req: Request) {
  const data = await body(req)
  if (!safeEqual(str(data.key), adminKey())) return fail(401, 'مفتاح الإدارة غير صحيح.')
  if (data.remove) await removeCategory(str(data.remove, 60))
  else {
    const name = str(data.name, 40)
    if (!name) return fail(400, 'اكتب اسم النشاط.')
    if (!(await addCategory(name))) return fail(409, 'هذا النشاط موجود.')
  }
  return Response.json({ categories: await listCategories() })
}
