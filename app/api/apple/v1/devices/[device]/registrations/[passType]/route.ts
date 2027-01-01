import { appleEnabled, meSerial } from '@/lib/apple-wallet'
import { q } from '@/lib/db'

/** أي بطاقات هذا الجهاز تغيّرت منذ آخر سؤال */
export async function GET(req: Request, { params }: { params: Promise<{ device: string; passType: string }> }) {
  const { device, passType } = await params
  if (!appleEnabled() || passType !== process.env.APPLE_PASS_TYPE_ID) return new Response(null, { status: 404 })
  const since = Number(new URL(req.url).searchParams.get('passesUpdatedSince')) || 0
  const rows = await q<{ id: string; apple_updated: number }>(
    `select c.id, c.apple_updated from apple_regs r join cards c on c.id = r.card_id
     where r.device = ?1 and c.apple_updated > ?2`, [device, since])
  // بطاقات العملاء الثابتة على الجهاز نفسه
  const mine = await q<{ code: string; apple_updated: number }>(
    `select c.code, c.apple_updated from apple_me_regs r join customers c on c.device_id = r.customer
     where r.device = ?1 and c.apple_updated > ?2`, [device, since])
  rows.push(...mine.map((m) => ({ id: meSerial(m.code), apple_updated: m.apple_updated })))
  if (!rows.length) return new Response(null, { status: 204 })
  return Response.json({
    serialNumbers: rows.map((r) => r.id),
    lastUpdated: String(Math.max(...rows.map((r) => r.apple_updated))),
  })
}
