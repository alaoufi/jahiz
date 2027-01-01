import { appleEnabled, isMeSerial, meBySerial, validAuth } from '@/lib/apple-wallet'
import { q } from '@/lib/db'
import { isUuid } from '@/lib/http'

type P = { params: Promise<{ device: string; passType: string; serial: string }> }
async function check(req: Request, params: P['params']) {
  const { device, passType, serial } = await params
  const ok = appleEnabled() && passType === process.env.APPLE_PASS_TYPE_ID && (isUuid(serial) || isMeSerial(serial))
    && /^[\w.-]{1,100}$/.test(device) && validAuth(req.headers.get('authorization'), serial)
  return ok ? { device, serial } : null
}

/** جهاز أضاف البطاقة: نحفظ رمز تنبيهه */
export async function POST(req: Request, { params }: P) {
  const ok = await check(req, params)
  if (!ok) return new Response(null, { status: 401 })
  const data = await req.json().catch(() => ({})) as { pushToken?: unknown }
  const token = typeof data.pushToken === 'string' ? data.pushToken.slice(0, 200) : ''
  if (!/^[0-9a-f]{8,200}$/i.test(token)) return new Response(null, { status: 400 })
  if (isMeSerial(ok.serial)) {
    // بطاقة العميل الثابتة
    const me = await meBySerial(ok.serial)
    if (!me) return new Response(null, { status: 401 })
    const was = await q('select 1 from apple_me_regs where device = ?1 and customer = ?2', [ok.device, me.device_id])
    await q(`insert into apple_me_regs (device, customer, push_token) values (?1, ?2, ?3)
      on conflict (device, customer) do update set push_token = excluded.push_token`, [ok.device, me.device_id, token])
    return new Response(null, { status: was.length ? 200 : 201 })
  }
  const had = await q('select 1 from apple_regs where device = ?1 and card_id = ?2', [ok.device, ok.serial])
  await q(`insert into apple_regs (device, card_id, push_token) values (?1, ?2, ?3)
    on conflict (device, card_id) do update set push_token = excluded.push_token`, [ok.device, ok.serial, token])
  return new Response(null, { status: had.length ? 200 : 201 })
}

/** جهاز حذف البطاقة */
export async function DELETE(req: Request, { params }: P) {
  const ok = await check(req, params)
  if (!ok) return new Response(null, { status: 401 })
  if (isMeSerial(ok.serial)) {
    const me = await meBySerial(ok.serial)
    if (me) await q('delete from apple_me_regs where device = ?1 and customer = ?2', [ok.device, me.device_id])
    return new Response(null, { status: 200 })
  }
  await q('delete from apple_regs where device = ?1 and card_id = ?2', [ok.device, ok.serial])
  return new Response(null, { status: 200 })
}
