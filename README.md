# رٌنْ RINN

تنبيه العميل عند جاهزية طلبه، مع أختام ولاء. موقع ويب يعمل على آيفون وأندرويد بدون تطبيق.

## طريقة العمل

1. الكاشير يضغط «طلب جديد»، فيظهر الرقم التالي مع رمز QR. الترقيم يبدأ من 1 كل يوم عمل.
2. العميل يمسح الرمز فتفتح صفحة طلبه، ويضغط «نبّهني».
3. المحل يضغط الرقم عند الجاهزية. أمامه 4 ثوانٍ للتراجع، ثم يصل التنبيه.
4. المحل يضغط الرقم مرة ثانية عند الاستلام، فيُضاف ختم للعميل.

الصفحات: `/setup` لإضافة محل (تحتاج `ADMIN_KEY`)، و`/login`، و`/shop` لشاشة الطلبات، و`/o/<token>` للعميل.

## التنبيهات

- **الصفحة مفتوحة:** لون وصوت، واهتزاز على أندرويد.
- **الشاشة مقفلة:** تنبيه المتصفح. على آيفون يعمل بعد إضافة الصفحة إلى الشاشة الرئيسية (iOS 16.4 فأحدث).
- **محفظة أبل (اختيارية):** تظهر على آيفون عند إضافة `APPLE_PASS_TYPE_ID` و`APPLE_TEAM_ID` و`APPLE_PASS_CERT` و`APPLE_PASS_KEY`. الشهادة تُنشأ دون Mac من صفحة `/setup/apple` (المفتاح يبقى في المتصفح). تحديث البطاقة الفوري على قفل الشاشة يحتاج ربط شهادة APNs بالعامل (`APPLE_APNS`)، وبدونه تتحدّث البطاقة عند فتحها.
- **محفظة Google (اختيارية):** تظهر عند إضافة `GOOGLE_WALLET_ISSUER_ID` و`GOOGLE_WALLET_SERVICE_ACCOUNT`.

## الاستضافة

Cloudflare Workers وقاعدة D1، والإعداد كله في `wrangler.jsonc`. العنوان `https://jahiz.alaoufi.me`.

النشر الأول من لوحة Cloudflare: Workers & Pages ثم Create ثم استيراد هذا المستودع، باسم `jahiz` وفرع `main`:

- أمر البناء: `npm run build`
- أمر النشر: `npx wrangler deploy`

بعد أول نشر أضف السر `ADMIN_KEY` (16 حرفًا على الأقل) من Settings ثم Variables and Secrets، ثم افتح `/setup`. كل دفع إلى `main` بعدها ينشر تلقائيًا.

جداول القاعدة في `db/schema.sql`. أي تعديل على قاعدة موجودة له ملف `db/migrations-NNN-*.sql` يُنفَّذ مرة واحدة من Console القاعدة في لوحة Cloudflare. لتطبيقها على قاعدة جديدة: `npx wrangler d1 execute jahiz --remote --file db/schema.sql`

## التطوير

```bash
npm install
ADMIN_KEY=local-admin-key-123 npm run dev   # قاعدة SQLite محلية في .data
npm test && npm run typecheck
```
