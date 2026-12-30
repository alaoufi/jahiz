import type { CustomerOrder } from './store'

/** الحالة وحدها، لسطر بطاقة المحفظة */
export function shortStatus(o: Pick<CustomerOrder, 'status' | 'remind_count'>) {
  switch (o.status) {
    case 'preparing': return 'قيد التحضير'
    case 'ready': return o.remind_count > 0 ? 'جاهز وينتظرك' : 'جاهز، تفضل بالاستلام'
    case 'picked_up': return 'تم الاستلام'
    case 'cancelled': return 'أُلغي الطلب'
    case 'expired': return 'لا يوجد طلب حالي'
  }
}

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
