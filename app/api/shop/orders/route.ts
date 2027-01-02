import { body, fail, sessionShop } from '@/lib/http'
import { cleanInvoice, createOrder, DuplicateInvoice, getShop, invoiceLive, listBoard } from '@/lib/store'
import { nextInvoice, seqOn, suggestInvoice } from '@/lib/numbering'
import { renewText, subOf, subsConfig } from '@/lib/subs'

async function shop() {
  const id = await sessionShop()
  return id ? getShop(id) : null
}

export async function GET() {
  const s = await shop()
  if (!s) return fail(401, 'سجّل الدخول من جديد.')
  return Response.json({ orders: await listBoard(s), next: (await seqOn(s.id)) ? await suggestInvoice(s.id) : '' })
}

export async function POST(req: Request) {
  const s = await shop()
  if (!s) return fail(401, 'سجّل الدخول من جديد.')
  // انتهاء الاشتراك يوقف إضافة الطلبات فقط: لا حذف ولا إلغاء، والطلبات الحية تكمل
  const subs = await subsConfig()
  if (subOf(s, subs).state === 'expired') return fail(402, `انتهى اشتراك المحل. ${renewText(subs)}.`)
  const invoice = cleanInvoice((await body(req)).invoice)
  if (invoice === undefined) return fail(400, 'رقم الطلب: حروف وأرقام فقط، حتى 20 خانة.')
  if (!invoice) return fail(400, 'أدخل رقم الطلب.')
  // الرقم الواحد لا يكون له طلبان قائمان معًا؛ يعود متاحًا بعد التسليم أو الإلغاء
  const dup = 'هذا الرقم له طلب قائم الآن. سلّمه أو ألغه أولًا.'
  if (await invoiceLive(s.id, invoice)) return fail(409, dup)
  try {
    const order = await createOrder(s, Date.now(), invoice)
    return Response.json({ order, next: (await seqOn(s.id)) ? nextInvoice(invoice) : '' })
  } catch (e) {
    if (e instanceof DuplicateInvoice) return fail(409, dup)
    throw e
  }
}
