import { redirect } from 'next/navigation'

/** صفحة الإعداد القديمة: انتقلت إلى الإدارة العامة */
export default function Setup() {
  redirect('/admin')
}
