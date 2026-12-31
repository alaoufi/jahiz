'use client'
import { api } from '../client'
import { Icon } from '../ui'

export type ShopTab = 'home' | 'archive' | 'stats' | 'settings' | 'sub'
export const SHOP_TABS: { id: ShopTab; href: string; label: string; icon: string }[] = [
  { id: 'home', href: '/shop', label: 'الرئيسية', icon: 'home' },
  { id: 'archive', href: '/shop/archive', label: 'الأرشيف', icon: 'archive' },
  { id: 'stats', href: '/shop/stats', label: 'الإحصائيات', icon: 'chart' },
  { id: 'settings', href: '/shop/settings', label: 'إدارة المحل', icon: 'store' },
]
/** تبويب الاشتراك يظهر فقط إذا فعّلت الإدارة العامة نظام الاشتراكات */
const tabs = (subs?: boolean) => (subs ? [...SHOP_TABS, { id: 'sub' as ShopTab, href: '/shop/subscription', label: 'الاشتراك', icon: 'card' }] : SHOP_TABS)
export const logout = async () => { await api('/api/logout', {}).catch(() => {}); location.href = '/login' }

/** تبويبات المحل: شريط سفلي على الجوال، وروابط في الترويسة على الشاشات الواسعة */
export function ShopTabs({ current, subs }: { current: ShopTab; subs?: boolean }) {
  return (
    <nav className="tabbar" aria-label="تبويبات المحل">
      {tabs(subs).map((t) => (
        <a key={t.id} href={t.href} aria-current={current === t.id ? 'page' : undefined}><Icon name={t.icon} />{t.label}</a>
      ))}
    </nav>
  )
}

/** هيكل صفحات المحل الداخلية (الأرشيف، الإحصائيات، الإدارة) بنفس قائمة التبويبات */
export function ShopShell({ current, name, logo, sub, subs, children }: {
  current: ShopTab; name: string; logo: string; sub: string; subs?: boolean; children: React.ReactNode
}) {
  return (
    <div className="dash">
      <aside className="side">
        <a className="back" href="/shop" aria-label="رجوع إلى الرئيسية"><Icon name="back" /></a>
        <div className="brand-row"><img src={logo} alt="" /><b>{name}</b><small>{sub}</small></div>
        <nav aria-label="تبويبات المحل">
          {tabs(subs).map((t) => (
            <a key={t.id} href={t.href} aria-current={current === t.id ? 'page' : undefined}><Icon name={t.icon} />{t.label}</a>
          ))}
        </nav>
        <div className="me"><span><small>رِنّ RINN</small></span><a href="/guide#shop">الدليل</a><button onClick={logout}>خروج</button></div>
      </aside>
      <main className="pane">{children}</main>
    </div>
  )
}
