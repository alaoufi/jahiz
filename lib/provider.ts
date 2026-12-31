import { q } from './db'

/** رقم تواصل مقدم الخدمة (رِنّ): يظهر للعميل في شاشة الانتظار والتوديع، ويعدّله المشرف */
export async function providerPhone() {
  return (await q<{ value: string }>(`select value from settings where key = 'provider_phone'`))[0]?.value ?? ''
}
/** أرقام مع + اختيارية في البداية، من 6 إلى 20 خانة. الأرقام العربية تُحوَّل، والفارغ يحذف الرقم */
export function cleanPhone(v: unknown) {
  const s = (typeof v === 'string' ? v : '').replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/[\s\-()]/g, '')
  if (!s) return ''
  return /^\+?\d{6,20}$/.test(s) ? s : null
}
export const setProviderPhone = (phone: string) => q(
  `insert into settings (key, value) values ('provider_phone', ?1) on conflict (key) do update set value = ?1`, [phone])
