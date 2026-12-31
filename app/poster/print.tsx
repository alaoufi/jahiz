'use client'
export default function PrintButton() {
  return <button className="btn go noprint" onClick={() => window.print()}>طباعة الملصق</button>
}
