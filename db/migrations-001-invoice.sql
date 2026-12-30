-- يُطبَّق مرة واحدة على قاعدة D1 الموجودة (Console في لوحة Cloudflare):
-- رقم الفاتورة الاختياري، ووقت التسليم لقائمة «تم تسليمها».
alter table orders add column picked_at integer;
alter table orders add column invoice text check (invoice is null or length(invoice) between 1 and 20);
