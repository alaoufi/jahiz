/** منطق الاشتراك الخالص (بلا قاعدة بيانات)، يُستعمل في الخادم وفي واجهة الإدارة */
export const DAY = 86_400_000
/** الشهر في الاشتراك 30 يومًا */
export const PERIOD_DAYS = 30
/** التنبيه بالتجديد يبدأ قبل الانتهاء بأسبوع */
export const WARN_DAYS = 7
export type SubsConfig = { on: boolean; price: number; trialDays: number; contact: string; startedAt: number }

export type SubState = 'off' | 'free' | 'trial' | 'active' | 'due' | 'expired'
export type Sub = { state: SubState; plan: 'trial' | 'paid' | 'free' | null; until: number | null; daysLeft: number | null }

/** حالة اشتراك محل أو فرع. النظام غير المفعّل يعني كل شيء مفتوح ولا يظهر للمحل شيء */
export function subOf(shop: { sub_until: number | null; sub_plan: string | null }, c: SubsConfig, now = Date.now()): Sub {
  if (!c.on) return { state: 'off', plan: null, until: null, daysLeft: null }
  if (shop.sub_plan === 'free') return { state: 'free', plan: 'free', until: null, daysLeft: null }
  const plan = shop.sub_plan === 'paid' ? 'paid' : 'trial'
  const until = shop.sub_until ?? c.startedAt + c.trialDays * DAY
  const daysLeft = Math.ceil((until - now) / DAY)
  const state: SubState = until <= now ? 'expired' : daysLeft <= WARN_DAYS ? 'due' : plan === 'paid' ? 'active' : 'trial'
  return { state, plan, until, daysLeft: Math.max(0, daysLeft) }
}

export const priceText = (c: SubsConfig) => `${c.price % 1 ? c.price.toFixed(2) : c.price} ريال شهريًا`
/** الرسالة التي يراها المحل عند توقف الخدمة أو اقتراب الانتهاء */
export const renewText = (c: SubsConfig) =>
  `جدّد اشتراكك بمبلغ ${priceText(c)}${c.contact ? `. للتجديد: ${c.contact}` : ''}`

