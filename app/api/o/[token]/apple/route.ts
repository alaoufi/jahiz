import { appleEnabled, buildPass, passHeaders } from '@/lib/apple-wallet'
import { ownOrder } from '@/lib/customer'
import { fail } from '@/lib/http'

export async function GET(_: Request, { params }: { params: Promise<{ token: string }> }) {
  if (!appleEnabled()) return fail(404, 'محفظة أبل غير مفعّلة.')
  const own = await ownOrder((await params).token)
  if (!own) return fail(403, 'هذا الطلب مربوط بجوال آخر.')
  return new Response(await buildPass(own.card.id), { headers: passHeaders })
}
