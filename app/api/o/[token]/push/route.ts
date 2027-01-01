import { ownOrder } from '@/lib/customer'
import { q } from '@/lib/db'
import { body, fail, str } from '@/lib/http'
import { refused, validEndpoint, validKeys } from '@/lib/webpush'

export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const own = await ownOrder((await params).token)
  if (!own) return fail(403, 'هذا الطلب مربوط بجوال آخر.')
  const { endpoint, keys } = await body(req) as { endpoint?: unknown; keys?: Record<string, unknown> }
  const p256dh = str(keys?.p256dh), auth = str(keys?.auth)
  if (!validEndpoint(endpoint) || !validKeys(p256dh, auth)) return fail(400, refused(endpoint))
  // خمسة اشتراكات تكفي لبطاقة واحدة؛ الأقدم يُحذف
  await q(`delete from push_subs where card_id = ?1 and endpoint != ?2 and endpoint not in
    (select endpoint from push_subs where card_id = ?1 and endpoint != ?2 order by rowid desc limit 4)`, [own.card.id, endpoint])
  await q(
    `insert into push_subs (endpoint, card_id, p256dh, auth) values (?1, ?2, ?3, ?4)
     on conflict (endpoint) do update set card_id = ?2, p256dh = ?3, auth = ?4`,
    [endpoint, own.card.id, p256dh, auth])
  return Response.json({ ok: true })
}
