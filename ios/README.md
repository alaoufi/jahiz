# رِنّ للآيفون (تطبيق + App Clip)

غلاف خفيف يعرض صفحة «رمزي» من الموقع ويضيف إشعار «طلبك جاهز» بصوت والجوال مقفل.
الـ App Clip يفتح بمسح رمز التسجيل دون تحميل من المتجر، ويسأل «السماح بالإشعارات» مرة واحدة.
الإذن المؤقت بلا سؤال (8 ساعات) احتياط فقط: منفّذ آخر وجده صامتًا والجوال مقفل.

## البناء
- المشروع يُولَّد من `project.yml` بأداة XcodeGen: `cd ios && xcodegen generate`.
- GitHub يبنيه على ماك مع كل تعديل في `ios/` (`.github/workflows/ios.yml`) بلا توقيع، للتحقق من سلامة الكود فقط.

## ما يلزم للتشغيل الفعلي (بعد حساب مطور أبل)
1. معرّفان في حساب المطور: `me.alaoufi.rinn` و`me.alaoufi.rinn.Clip`، مع Push Notifications وAssociated Domains.
2. مفتاح إشعارات (APNs Auth Key, ملف .p8).
3. أسرار Cloudflare: `APPLE_TEAM_ID` و`APNS_KEY_ID` و`APNS_KEY` (محتوى ملف .p8). لا تُكتب في المستودع ولا في المحادثة.
4. بناء موقّع ورفع إلى TestFlight، ثم إعداد تجربة الـ App Clip في App Store Connect على رابط `/me`.

## الخادم
- `lib/apns.ts`: الإرسال. `app/api/me/apns`: استقبال رمز الجهاز. `app/.well-known/apple-app-site-association`: ربط الموقع بالتطبيق.
- رمز الجهاز يُحفظ في جدول `settings` بمفتاح `apns:<device>` (حل مؤقت للتجربة).

## عند تغيير النطاق
غيّر `RINN_HOST` وقيم `associated-domains` في `project.yml`.
