import type { CustomerOrder } from './store'

export function statusText(o: Pick<CustomerOrder, 'label' | 'status' | 'remind_count'>) {
  switch (o.status) {
    case 'preparing': return `طلبك رقم ${o.label} قيد التحضير`
    case 'ready': return o.remind_count > 0
      ? `تذكير${o.remind_count > 1 ? ` ${o.remind_count}` : ''}: طلبك رقم ${o.label} جاهز وينتظرك`
      : `طلبك رقم ${o.label} جاهز`
    case 'picked_up': return `تم استلام الطلب ${o.label}`
    case 'cancelled': return `أُلغي الطلب ${o.label}`
    case 'expired': return 'لا يوجد طلب حالي'
  }
}
