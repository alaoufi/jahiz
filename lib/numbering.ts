import { q } from './db'

/** الرقم التالي: يزيد آخر مجموعة أرقام في رقم الطلب واحدًا ويحافظ على البادئة والأصفار (A-009 ثم A-010).
 *  رقم بلا أرقام في آخره، أو تجاوز 20 خانة، لا تالي له. */
export function nextInvoice(v: string | null | undefined) {
  const m = /^(.*?)(\d+)$/.exec(v ?? '')
  if (!m) return ''
  const n = (BigInt(m[2]) + 1n).toString().padStart(m[2].length, '0')
  return m[1].length + n.length <= 20 ? m[1] + n : ''
}

const key = (shopId: string) => `seq:${shopId}`
/** خيار المحل (لكل فرع وحده): تعبئة رقم الطلب التالي آليًا بعد أول رقم */
export async function seqOn(shopId: string) {
  return (await q<{ value: string }>('select value from settings where key = ?1', [key(shopId)]))[0]?.value === '1'
}
export const setSeq = (shopId: string, on: boolean) => on
  ? q(`insert into settings (key, value) values (?1, '1') on conflict (key) do update set value = '1'`, [key(shopId)])
  : q('delete from settings where key = ?1', [key(shopId)])

/** التالي بعد آخر رقم أُدخل في المحل؛ فارغ إن لم يُدخل رقم بعد */
export async function suggestInvoice(shopId: string) {
  const [last] = await q<{ invoice: string }>(
    'select invoice from orders where shop_id = ?1 and invoice is not null order by created_at desc, number desc limit 1', [shopId])
  return nextInvoice(last?.invoice)
}
