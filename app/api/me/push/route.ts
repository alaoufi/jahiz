import { q } from '@/lib/db'
import { body, deviceId, fail, str } from '@/lib/http'
import { refused, validEndpoint, validKeys } from '@/lib/webpush'

/** اشتراك تنبيهات على رمز العميل: يصله تنبيه أي طلب يُربط برمزه في أي محل */
export async function POST(req: Request) {
  const device = await deviceId()
  if (!device || !(await q('select 1 from customers where device_id = ?1', [device])).length) return fail(403, 'افتح صفحة رمزك أولًا.')
  const { endpoint, keys } = await body(req) as { endpoint?: unknown; keys?: Record<string, unknown> }
  const p256dh = str(keys?.p256dh), auth = str(keys?.auth)
  if (!validEndpoint(endpoint) || !validKeys(p256dh, auth)) return fail(400, refused(endpoint))
  await q(`delete from customer_subs where device_id = ?1 and endpoint != ?2 and endpoint not in
    (select endpoint from customer_subs where device_id = ?1 and endpoint != ?2 order by rowid desc limit 2)`, [device, endpoint])
  await q(
    `insert into customer_subs (endpoint, device_id, p256dh, auth) values (?1, ?2, ?3, ?4)
     on conflict (endpoint) do update set device_id = ?2, p256dh = ?3, auth = ?4`, [endpoint, device, p256dh, auth])
  return Response.json({ ok: true })
}
