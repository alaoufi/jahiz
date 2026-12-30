import { body, fail, sessionShop } from '@/lib/http'
import { cleanInvoice, createOrder, getShop, listBoard } from '@/lib/store'

async function shop() {
  const id = await sessionShop()
  return id ? getShop(id) : null
}

export async function GET() {
  const s = await shop()
  return s ? Response.json({ orders: await listBoard(s) }) : fail(401, 'سجّل الدخول من جديد.')
}

export async function POST(req: Request) {
  const s = await shop()
  if (!s) return fail(401, 'سجّل الدخول من جديد.')
  const invoice = cleanInvoice((await body(req)).invoice)
  if (invoice === undefined) return fail(400, 'رقم الفاتورة: حروف وأرقام فقط، حتى 20 خانة.')
  return Response.json({ order: await createOrder(s, Date.now(), invoice) })
}
