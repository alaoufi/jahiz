'use client'
import { useEffect, useState } from 'react'
import { api } from '../../client'

type Category = { id: string; name: string }

/** الإدارة: قائمة الأنشطة التي يختار منها كل محل نشاطه */
export default function Categories() {
  const [key, setKey] = useState('')
  const [name, setName] = useState('')
  const [list, setList] = useState<Category[]>([])
  const [error, setError] = useState('')
  useEffect(() => { fetch('/api/admin/categories').then((r) => r.json()).then((d) => setList(d.categories), () => {}) }, [])
  async function send(data: object) {
    setError('')
    try { setList((await api<{ categories: Category[] }>('/api/admin/categories', { key, ...data })).categories); setName('') }
    catch (err) { setError((err as Error).message) }
  }
  return (
    <form className="form" onSubmit={(e) => { e.preventDefault(); void send({ name }) }}>
      <h1>تصنيف الأنشطة</h1>
      <p>يختار كل محل نشاطه من هذه القائمة في إعداداته.</p>
      <label>مفتاح الإدارة<input type="password" dir="ltr" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} required /></label>
      <label>نشاط جديد<input value={name} maxLength={40} placeholder="مثل: مطعم، مقهى، مخبز" onChange={(e) => setName(e.target.value)} required /></label>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="btn">إضافة</button>
      <ul className="cats">
        {list.map((c) => (
          <li key={c.id}>{c.name}
            <button type="button" className="btn quiet" disabled={!key}
              onClick={() => { if (confirm(`حذف «${c.name}»؟ المحلات التي اختارته تصبح بلا نشاط.`)) void send({ remove: c.id }) }}>حذف</button>
          </li>
        ))}
        {!list.length && <li>لا توجد أنشطة بعد.</li>}
      </ul>
      <a className="btn quiet" href="/setup">رجوع</a>
    </form>
  )
}
