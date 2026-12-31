-- رمز العميل الثابت: رمز واحد لكل جوال يصلح في كل المحلات، يمسحه الكاشير
create table if not exists customers (
  device_id text primary key,
  code text not null unique,
  google_saved integer not null default 0,
  created_at integer not null
);
create table if not exists customer_subs (
  endpoint text primary key,
  device_id text not null references customers(device_id) on delete cascade,
  p256dh text not null,
  auth text not null
);
create index if not exists customer_subs_device_idx on customer_subs (device_id);
-- رقم جوال العميل يُسجَّل أول مرة (سطر مستقل ليصلح حتى لو أُنشئ الجدول قبله)
alter table customers add column phone text check (phone is null or length(phone) between 9 and 16);
