import { can, currentAdmin } from '@/lib/admin'
import { body, fail, str } from '@/lib/http'
import { addCategory, listCategories, removeCategory, setReadyText } from '@/lib/store'

/** قائمة الأنشطة عامة (يختار منها المحل)، والإضافة والتعديل والحذف للمشرف */
export async function GET() {
  return Response.json({ categories: await listCategories() })
}

export async function POST(req: Request) {
  const data = await body(req)
  if (!can(await currentAdmin(), 'categories')) return fail(403, 'الأنشطة للمشرف فقط.')
  const ready = str(data.readyText, 40) || null
  if (data.remove) await removeCategory(str(data.remove, 60))
  else if (data.id) await setReadyText(str(data.id, 60), ready)
  else {
    const name = str(data.name, 40)
    if (!name) return fail(400, 'اكتب اسم النشاط.')
    if (!(await addCategory(name, ready))) return fail(409, 'هذا النشاط موجود.')
  }
  return Response.json({ categories: await listCategories() })
}
