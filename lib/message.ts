import type { CustomerOrder } from './store'

/** عبارة الجاهزية حسب نشاط المحل، والافتراضية «طلبك جاهز» */
export const readyText = (o: { ready_text?: string | null }) => o.ready_text ?? 'طلبك جاهز'

export function statusText(o: Pick<CustomerOrder, 'label' | 'status' | 'remind_count'> & { ready_text?: string | null }) {
  switch (o.status) {
    case 'preparing': return `طلبك رقم ${o.label} قيد التحضير`
    case 'ready': return o.remind_count > 0
      ? `تذكير${o.remind_count > 1 ? ` ${o.remind_count}` : ''}: ${readyText(o)} (رقم ${o.label})`
      : `${readyText(o)} (رقم ${o.label})`
    case 'picked_up': return `تم استلام الطلب ${o.label}`
    case 'cancelled': return `أُلغي الطلب ${o.label}`
    case 'expired': return 'لا يوجد طلب حالي'
  }
}

/** رسالة اكتمال الطلب: يكتبها المحل، والافتراضية شكر باسمه */
export const thanksText = (o: { thanks?: string | null; shop_name: string }) => o.thanks ?? `نشكر لكم اختياركم ${o.shop_name}`

/** نص البطاقة الحية على شاشة القفل: الرقم ظاهر بجانبه فلا يتكرر */
export const activityText = (o: { status: CustomerOrder['status']; ready_text?: string | null }) =>
  o.status === 'preparing' ? 'قيد التحضير' : o.status === 'ready' ? readyText(o) : o.status === 'picked_up' ? 'تم الاستلام' : 'انتهى الطلب'
