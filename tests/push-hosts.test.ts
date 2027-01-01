import { expect, test } from 'vitest'
process.env.LOCAL_DB = ':memory:'
const { refused, validEndpoint } = await import('../lib/webpush')
test('عناوين خدمات التنبيه: عنوانا قوقل مقبولان، والمشابهة مرفوضة مع ذكر السبب', () => {
  for (const h of ['fcm.googleapis.com', 'jmt17.google.com', 'web.push.apple.com']) expect(validEndpoint(`https://${h}/fcm/send/x`)).toBe(true)
  for (const h of ['google.com', 'jmt17.google.com.evil.example', 'x.jmt17.google.com', 'mail.google.com']) expect(validEndpoint(`https://${h}/x`)).toBe(false)
  expect(validEndpoint('http://jmt17.google.com/x')).toBe(false)
  expect(refused('https://new.push.example/secret-token')).toBe('خدمة تنبيهات غير معروفة: new.push.example')
})
