'use client'
import { useState } from 'react'
import { ApiError, api } from '../../client'
import { ask } from '../../dialog'
import { Icon } from '../../ui'

export type Row = { id: string; label: string; status: string; time: string; prep: string | null; wait: string | null; stars: number | null; note: string | null }
export type Group = { day: string; rows: Row[] }
const STATUS: Record<string, { label: string; cls: string }> = {
  picked_up: { label: 'تم التسليم', cls: 'on' }, cancelled: { label: 'ملغى', cls: 'stop' }, expired: { label: 'لم يُستلم', cls: 'bell' },
}

/** أرشيف الطلبات: كل يوم مجموعة تنطوي، وكل طلب بطاقة من سطرين مع زر حذف */
export default function ArchiveList({ initial, days, period }: { initial: Group[]; days: number; period: string }) {
  const [groups, setGroups] = useState(initial)
  const [error, setError] = useState('')
  const remove = async (r: Row) => {
    if (!(await ask({ tone: 'danger', title: `حذف الطلب ${r.label}؟`, text: 'يُحذف من الأرشيف نهائيًا مع تقييمه، ولا يمكن استرجاعه.', ok: 'حذف', cancel: 'تراجع' }))) return
    setError('')
    try {
      await api('/api/shop/archive', { remove: r.id })
      setGroups((g) => g.map((x) => ({ ...x, rows: x.rows.filter((y) => y.id !== r.id) })).filter((x) => x.rows.length))
    } catch (e) { setError(e instanceof ApiError ? e.message : 'تعذّر الحذف، حاول مرة أخرى.') }
  }
  const cancelled = groups.reduce((n, g) => n + g.rows.filter((r) => r.status === 'cancelled').length, 0)
  const clear = async () => {
    if (!(await ask({ tone: 'danger', size: 'md', title: `حذف ${cancelled} طلب ملغى؟`, text: `تُحذف كل الطلبات الملغاة في فترة «${period}» نهائيًا، ولا يمكن استرجاعها. المُسلَّمة تبقى.`, ok: 'حذف الملغاة', cancel: 'تراجع' }))) return
    setError('')
    try {
      await api('/api/shop/archive', { cancelled: days })
      setGroups((g) => g.map((x) => ({ ...x, rows: x.rows.filter((y) => y.status !== 'cancelled') })).filter((x) => x.rows.length))
    } catch (e) { setError(e instanceof ApiError ? e.message : 'تعذّر الحذف، حاول مرة أخرى.') }
  }
  if (!groups.length) return <p className="empty">لا طلبات منتهية في هذه الفترة.</p>
  return (
    <div className="groups">
      {cancelled > 0 && <button className="btn stop sm clear" onClick={clear}><Icon name="trash" />حذف كل الملغاة ({cancelled})</button>}
      {error && <p className="error" role="alert">{error}</p>}
      {groups.map((g, i) => (
        <details key={g.day} className="fold" open={i === 0}>
          <summary><span className="tt">{g.day}<small>{g.rows.length} طلب، {g.rows.filter((r) => r.status === 'picked_up').length} مُسلَّم</small></span></summary>
          <ul className="arch">
            {g.rows.map((r) => (
              <li key={r.id} className={`st-${r.status}`}>
                <b className="no" dir="auto">{r.label}</b>
                <span className={`pill ${STATUS[r.status]?.cls ?? ''}`}>{STATUS[r.status]?.label ?? r.status}</span>
                <button className="del" onClick={() => remove(r)} aria-label={`حذف الطلب ${r.label}`}><Icon name="trash" /></button>
                <span className="meta">
                  <span>{r.time}</span>
                  {r.prep && <span>تجهيز {r.prep}</span>}
                  {r.wait && <span>انتظار {r.wait}</span>}
                  {r.stars != null && <span className="stars-sm" aria-label={`${r.stars} من 5`}>{'★'.repeat(r.stars)}</span>}
                </span>
                {r.note && <span className="said">«{r.note}»</span>}
              </li>
            ))}
          </ul>
        </details>
      ))}
    </div>
  )
}
