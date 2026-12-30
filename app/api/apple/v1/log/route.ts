/** المحفظة ترسل هنا أخطاءها، فتظهر في سجلات Cloudflare */
export async function POST(req: Request) {
  const data = await req.json().catch(() => null) as { logs?: unknown } | null
  if (Array.isArray(data?.logs)) for (const line of data.logs.slice(0, 20)) console.warn('apple wallet:', String(line).slice(0, 500))
  return new Response(null, { status: 200 })
}
