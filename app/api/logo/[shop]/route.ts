import { getLogo } from '@/lib/store'

/** شعار المحل صورة عامة: تعرضه صفحة العميل وبطاقة المحفظة */
export async function GET(_: Request, { params }: { params: Promise<{ shop: string }> }) {
  const logo = await getLogo((await params).shop)
  if (!logo) return new Response('not found', { status: 404 })
  return new Response(Buffer.from(logo.slice(logo.indexOf(',') + 1), 'base64'), {
    headers: { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=300' },
  })
}
