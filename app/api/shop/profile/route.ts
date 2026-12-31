import { body, fail, sessionShop, str } from '@/lib/http'
import { cleanLogo, getShop, setProfile } from '@/lib/store'

/** اسم المحل ونشاطه وشعاره (logo: null يحذفه، وغيابه يبقيه كما هو) */
export async function POST(req: Request) {
  const id = await sessionShop()
  const shop = id && (await getShop(id))
  if (!shop) return fail(401, 'سجّل الدخول من جديد.')
  if (shop.org_id) return fail(403, 'هذه الإعدادات تُدار من حساب المنشأة الرئيسية.')
  const data = await body(req)
  const name = str(data.name, 60)
  if (!name) return fail(400, 'اكتب اسم المحل.')
  const logo = 'logo' in data ? cleanLogo(data.logo) : undefined
  if ('logo' in data && logo === undefined) return fail(400, 'الشعار غير مناسب. اختر صورة أصغر.')
  await setProfile(shop.id, { name, category: str(data.category, 60) || null, logo, ready: str(data.ready, 40) || null, thanks: str(data.thanks, 120) || null })
  return Response.json({ ok: true })
}
