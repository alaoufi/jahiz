-- رمز العميل الثابت: رمز واحد لكل جوال يصلح في كل المحلات، ومنشئ الرمز يُختار لكل محل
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
alter table shops add column code_by text not null default 'shop' check (code_by in ('shop', 'customer'));
