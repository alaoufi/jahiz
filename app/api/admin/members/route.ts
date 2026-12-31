import { type Role, can, cleanUsername, currentAdmin, listAdmins, removeAdmin, saveAdmin } from '@/lib/admin'
import { body, fail, str } from '@/lib/http'

/** أعضاء الإدارة: للمشرف فقط */
export async function POST(req: Request) {
  const me = await currentAdmin()
  if (!can(me, 'members')) return fail(403, 'هذه الصفحة للمشرف فقط.')
  const data = await body(req)
  const remove = str(data.remove, 60), id = str(data.id, 60)
  if (remove) {
    if (remove === me!.id) return fail(400, 'لا يمكنك حذف حسابك.')
    if (!(await removeAdmin(remove))) return fail(400, 'لا يمكن حذف آخر مشرف.')
    return Response.json({ members: await listAdmins() })
  }
  const role: Role = data.role === 'supervisor' ? 'supervisor' : 'operator'
  const name = str(data.name, 60)
  const password = typeof data.password === 'string' ? data.password : ''
  if (!name) return fail(400, 'اكتب الاسم.')
  if (password && (password.length < 8 || password.length > 200)) return fail(400, 'كلمة المرور 8 أحرف على الأقل.')
  if (id) {
    if (id === me!.id && role !== 'supervisor') return fail(400, 'لا يمكنك تغيير دورك بنفسك.')
    if (!(await saveAdmin({ id, username: '', name, role, password: password || undefined }))) return fail(400, 'يجب أن يبقى مشرف واحد على الأقل.')
  } else {
    const username = cleanUsername(data.username)
    if (!username) return fail(400, 'اسم المستخدم: حروف إنجليزية وأرقام، من 3 إلى 30.')
    if (!password) return fail(400, 'كلمة المرور 8 أحرف على الأقل.')
    if (!(await saveAdmin({ username, name, role, password }))) return fail(409, 'اسم المستخدم مستخدم.')
  }
  return Response.json({ members: await listAdmins() })
}
