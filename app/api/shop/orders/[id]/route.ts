import { after } from 'next/server'
import { body, fail, isUuid, sessionShop, str } from '@/lib/http'
import { syncCustomer } from '@/lib/notify'
import { type Action, act, cleanMobile, linkCard, linkCustomer, linkPhone } from '@/lib/store'

const ACTIONS: Action[] = ['ready', 'remind', 'pickup', 'cancel', 'redeem']

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const shopId = await sessionShop()
  if (!shopId) return fail(401, 'سجّل الدخول من جديد.')
  const { id } = await params
  const data = await body(req)
  const action = str(data.action)
  if (!isUuid(id)) return fail(404, 'الطلب غير موجود.')

  if (action === 'phone') {
    const phone = cleanMobile(data.phone)
    if (!phone) return fail(400, 'اكتب رقم جوال صحيحًا، مثل 05xxxxxxxx.')
    if (!(await linkPhone(shopId, id, phone))) return fail(404, 'هذا الرقم غير مسجل. اطلب من العميل مسح الرمز.')
  } else if (action === 'link') {
    // بطاقة المحل من المحفظة، أو رمز العميل الثابت الذي يصلح في كل المحلات
    const code = str(data.card, 200)
    if (!(await linkCard(shopId, id, code)) && !(await linkCustomer(shopId, id, code))) return fail(404, 'الرمز غير معروف. اطلب من العميل فتح «رمزي» في رِنّ.')
  } else if (!ACTIONS.includes(action as Action)) {
    return fail(400, 'إجراء غير معروف.')
  } else if (!(await act(shopId, id, action as Action))) {
    return fail(409, 'تغيّرت حالة الطلب من جهاز آخر.')
  }
  after(() => syncCustomer(id, action === 'ready' || action === 'remind' || action === 'pickup'))
  return Response.json({ ok: true })
}
