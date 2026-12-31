'use client'
import { api } from '../client'
import { Icon } from '../ui'

export type ShopTab = 'home' | 'archive' | 'stats' | 'settings'
export const SHOP_TABS: { id: ShopTab; href: string; label: string; icon: string }[] = [
  { id: 'home', href: '/shop', label: 'الرئيسية', icon: 'home' },
  { id: 'archive', href: '/shop/archive', label: 'الأرشيف', icon: 'archive' },
  { id: 'stats', href: '/shop/stats', label: 'الإحصائيات', icon: 'chart' },
  { id: 'settings', href: '/shop/settings', label: 'إدارة المحل', icon: 'store' },
]
export const logout = async () => { await api('/api/logout', {}).catch(() => {}); location.href = '/login' }

/** تبويبات المحل: شريط سفلي على الجوال، وروابط في الترويسة على الشاشات الواسعة */
export function ShopTabs({ current }: { current: ShopTab }) {
  return (
    <nav className="tabbar" aria-label="تبويبات المحل">
      {SHOP_TABS.map((t) => (
        <a key={t.id} href={t.href} aria-current={current === t.id ? 'page' : undefined}><Icon name={t.icon} />{t.label}</a>
      ))}
    </nav>
  )
}

/** هيكل صفحات المحل الداخلية (الأرشيف، الإحصائيات، الإدارة) بنفس قائمة التبويبات */
export function ShopShell({ current, name, logo, sub, children }: {
  current: ShopTab; name: string; logo: string; sub: string; children: React.ReactNode
}) {
  return (
    <div className="dash">
      <aside className="side">
        <a className="back" href="/shop" aria-label="رجوع إلى الرئيسية"><Icon name="back" /></a>
        <div className="brand-row"><img src={logo} alt="" /><b>{name}</b><small>{sub}</small></div>
        <nav aria-label="تبويبات المحل">
          {SHOP_TABS.map((t) => (
            <a key={t.id} href={t.href} aria-current={current === t.id ? 'page' : undefined}><Icon name={t.icon} />{t.label}</a>
          ))}
        </nav>
        <div className="me"><span><small>رِنّ RINN</small></span><button onClick={logout}>خروج</button></div>
      </aside>
      <main className="pane">{children}</main>
    </div>
  )
}
