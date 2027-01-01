import { q } from './db'

/** آخر محاولة إرسال لعميل، لكل قناة: تفرّق بين «المزود رفض» و«المزود قبل والجوال لم يعرضه» */
export type Delivery = { at: number; kind: 'order' | 'test'; web: (number | string)[]; wallet: string | null }
const key = (deviceId: string) => `delivery:${deviceId}`
export async function getDelivery(deviceId: string): Promise<Delivery | null> {
  const v = (await q<{ value: string }>('select value from settings where key = ?1', [key(deviceId)]))[0]?.value
  return v ? JSON.parse(v) as Delivery : null
}
export const saveDelivery = (deviceId: string, d: Delivery) => q(
  'insert into settings (key, value) values (?1, ?2) on conflict (key) do update set value = ?2', [key(deviceId), JSON.stringify(d)])
