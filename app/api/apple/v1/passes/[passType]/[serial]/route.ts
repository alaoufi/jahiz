import { appleEnabled, buildMePass, buildPass, isMeSerial, meBySerial, passHeaders, validAuth } from '@/lib/apple-wallet'
import { q } from '@/lib/db'
import { isUuid } from '@/lib/http'

/** أحدث نسخة من البطاقة، تطلبها المحفظة عند التحديث */
export async function GET(req: Request, { params }: { params: Promise<{ passType: string; serial: string }> }) {
  const { passType, serial } = await params
  if (!appleEnabled() || passType !== process.env.APPLE_PASS_TYPE_ID || !(isUuid(serial) || isMeSerial(serial))) return new Response(null, { status: 404 })
  if (!validAuth(req.headers.get('authorization'), serial)) return new Response(null, { status: 401 })
  const me = await meBySerial(serial)
  const [card] = me ? [me] : await q<{ apple_updated: number }>('select apple_updated from cards where id = ?1', [serial])
  if (!card) return new Response(null, { status: 404 })
  const modified = new Date(card.apple_updated || Date.now()).toUTCString()
  const since = req.headers.get('if-modified-since')
  if (since && card.apple_updated && Date.parse(since) >= Math.floor(card.apple_updated / 1000) * 1000) {
    return new Response(null, { status: 304 })
  }
  return new Response(me ? await buildMePass(me.device_id, me.code) : await buildPass(serial), { headers: { ...passHeaders, 'last-modified': modified } })
}
