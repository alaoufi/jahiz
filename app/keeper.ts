/** انتظار بالصوت للآيفون: سفاري يوقف الصفحة عند قفل الشاشة إلا إذا كانت تشغّل صوتًا.
 *  نشغّل صوتًا لا يُسمع من ضغطة العميل، فتبقى الصفحة تسأل عن الطلب، وعند الجاهزية يتحول إلى رنّة.
 *  عنصر واحد للاثنين: سفاري لا يسمح بتشغيل عنصر جديد والشاشة مقفلة.
 *  يتوقف إن أغلق العميل سفاري نهائيًا، أو شغّل صوتًا من تطبيق آخر. */
function wav(rate: number, seconds: number, at: (t: number, i: number) => number) {
  const n = Math.floor(rate * seconds), b = new DataView(new ArrayBuffer(44 + n * 2))
  const tag = (o: number, s: string) => [...s].forEach((c, i) => b.setUint8(o + i, c.charCodeAt(0)))
  tag(0, 'RIFF'); b.setUint32(4, 36 + n * 2, true); tag(8, 'WAVEfmt '); b.setUint32(16, 16, true)
  b.setUint16(20, 1, true); b.setUint16(22, 1, true); b.setUint32(24, rate, true); b.setUint32(28, rate * 2, true)
  b.setUint16(32, 2, true); b.setUint16(34, 16, true); tag(36, 'data'); b.setUint32(40, n * 2, true)
  for (let i = 0; i < n; i++) b.setInt16(44 + i * 2, Math.round(at(i / rate, i) * 32767), true)
  return URL.createObjectURL(new Blob([b.buffer], { type: 'audio/wav' }))
}
/** ليس صفرًا تامًا، حتى لا يعدّه المتصفح صمتًا فيوقف الصفحة */
const quiet = () => wav(8000, 10, (_, i) => (i % 2 ? 1 : -1) / 32767)
const NOTES = [[0, 2093], [0.3, 2637], [0.6, 3136], [1.05, 2093], [1.35, 2637], [1.65, 3136]]
const loud = () => wav(22050, 2.1, (t) => {
  const n = NOTES.find(([s]) => t >= s && t < s + 0.26)
  if (!n) return 0
  const fade = Math.min(1, (t - n[0]) / 0.01, (n[0] + 0.26 - t) / 0.03)
  return fade * 0.49 * (Math.sign(Math.sin(2 * Math.PI * n[1] * t)) + Math.sign(Math.sin(Math.PI * n[1] * t)))
})

export type Keeper = ReturnType<typeof createKeeper>
export function createKeeper(h: { tick: () => void; stopped: () => void; mute: () => void }) {
  const el = new Audio(), urls = { quiet: quiet(), loud: loud() }
  let mode: 'off' | 'quiet' | 'loud' = 'off', last = 0
  el.loop = true
  el.addEventListener('timeupdate', () => { if (Date.now() - last > 3000) { last = Date.now(); h.tick() } })
  const play = async (next: 'quiet' | 'loud') => {
    if (mode !== next) { mode = next; el.src = urls[next] }
    await el.play()
  }
  // إيقاف من خارجنا: مكالمة أو صوت من تطبيق آخر. نخبر العميل بدل أن يظن أن الانتظار قائم
  el.addEventListener('pause', () => { if (mode !== 'off') setTimeout(() => { if (mode !== 'off' && el.paused) h.stopped() }, 400) })
  const label = (title: string, shop: string) => {
    if (!('mediaSession' in navigator)) return
    navigator.mediaSession.metadata = new MediaMetadata({ title, artist: shop, album: 'رِنّ', artwork: [{ src: '/icon-512.png', sizes: '512x512', type: 'image/png' }] })
    // زر الإيقاف في شاشة القفل: يسكت الرنّة، ولا يقطع الانتظار
    navigator.mediaSession.setActionHandler('pause', () => { if (mode === 'loud') h.mute(); else void play('quiet').catch(() => {}) })
    navigator.mediaSession.setActionHandler('play', () => void el.play().catch(() => {}))
  }
  return {
    label,
    wait: () => {
      const s = (navigator as { audioSession?: { type: string } }).audioSession
      if (s) s.type = 'playback'
      return play('quiet')
    },
    ring: () => play('loud'),
    hush: () => { if (mode === 'loud') void play('quiet').catch(() => {}) },
    end: () => { mode = 'off'; el.pause(); el.removeAttribute('src'); el.load(); if ('mediaSession' in navigator) navigator.mediaSession.metadata = null },
  }
}
