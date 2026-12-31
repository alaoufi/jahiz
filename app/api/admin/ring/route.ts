import { can, currentAdmin } from '@/lib/admin'
import { body, fail, str } from '@/lib/http'
import { cleanRing, ring, ringLog, ringSettings, saveRing } from '@/lib/ring'

/** رنّة الاتصال: حفظ الإعداد، أو تجربة على رقم يكتبه المشرف. للمشرف فقط */
export async function POST(req: Request) {
  if (!can(await currentAdmin(), 'subs')) return fail(403, 'هذا الإعداد للمشرف فقط.')
  const data = await body(req)
  if ('test' in data) {
    const result = await ring(str(data.test, 24), (await ringSettings()).seconds)
    return Response.json({ result, log: await ringLog() })
  }
  const s = cleanRing(data)
  if (!s) return fail(400, 'مدة الرنّة من 5 إلى 30 ثانية.')
  await saveRing(s)
  return Response.json({ settings: s })
}
