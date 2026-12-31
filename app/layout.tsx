import type { Metadata, Viewport } from 'next'
import '@fontsource-variable/alexandria'
import './globals.css'
import { Dialogs } from './dialog'

export const metadata: Metadata = {
  title: 'رِنّ RINN', description: 'تنبيه العميل عند جاهزية طلبه',
  icons: { icon: '/icon-192.png', apple: '/icon-192.png' }, robots: { index: false },
}
export const viewport: Viewport = { themeColor: '#16302B', width: 'device-width', initialScale: 1, viewportFit: 'cover' }

export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="ar" dir="rtl"><body>{children}<Dialogs /></body></html>
}
