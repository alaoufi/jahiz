'use client'
import { useEffect, useRef, useState } from 'react'
import { outside } from './ui'

/** رسائل التطبيق كلها بنمط واحد: بطاقة مرتفعة بشارة أيقونة، يتغير لونها وحجمها حسب نوع الرسالة.
 *  ask() بديل confirm() و alert(): يرجع true عند الموافقة و false عند الإلغاء. */
export type Tone = 'danger' | 'warn' | 'info' | 'success'
export type Ask = { title: string; text?: string; tone?: Tone; ok?: string; cancel?: string | null; size?: 'sm' | 'md' }

let opener: ((a: Ask) => Promise<boolean>) | null = null
export const ask = (a: Ask) => (opener ? opener(a) : Promise.resolve(window.confirm(a.title)))

const ICONS: Record<Tone, string> = {
  danger: 'M12 9v4M12 17h.01M10.3 3.9 2.4 17.5A2 2 0 0 0 4.1 20.5h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z',
  warn: 'M12 8v5M12 16.5h.01M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20',
  info: 'M12 16v-5M12 7.5h.01M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20',
  success: 'M20 6 9 17l-5-5',
}

export function Dialogs() {
  const ref = useRef<HTMLDialogElement>(null)
  const [cur, setCur] = useState<{ a: Ask; done: (v: boolean) => void } | null>(null)
  useEffect(() => {
    opener = (a) => new Promise<boolean>((done) => setCur({ a, done }))
    return () => { opener = null }
  }, [])
  useEffect(() => { if (cur) ref.current?.showModal() }, [cur])
  if (!cur) return null
  const { a } = cur
  const tone = a.tone ?? 'info'
  const close = (v: boolean) => { ref.current?.close(); cur.done(v); setCur(null) }
  return (
    <dialog ref={ref} className={`msg tone-${tone} ${a.size ?? 'sm'}`} onCancel={(e) => { e.preventDefault(); close(false) }} onClick={(e) => { if (outside(e)) close(false) }}
      aria-labelledby="msg-title" aria-describedby={a.text ? 'msg-text' : undefined}>
      <span className="msg-badge" aria-hidden>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d={ICONS[tone]} /></svg>
      </span>
      <h2 id="msg-title">{a.title}</h2>
      {a.text && <p id="msg-text">{a.text}</p>}
      <div className="msg-actions">
        <button className="msg-ok" autoFocus onClick={() => close(true)}>{a.ok ?? 'موافق'}</button>
        {a.cancel !== null && <button className="msg-cancel" onClick={() => close(false)}>{a.cancel ?? 'تراجع'}</button>}
      </div>
    </dialog>
  )
}
