-- بطاقة العميل الثابتة في محفظة أبل: أجهزة أضافت البطاقة، ووقت آخر تحديث لها
create table if not exists apple_me_regs (
  device text not null,
  customer text not null references customers(device_id) on delete cascade,
  push_token text not null,
  primary key (device, customer)
);
create index if not exists apple_me_regs_customer_idx on apple_me_regs (customer);
alter table customers add column apple_updated integer not null default 0;
