-- الاشتراكات: إعدادات عامة، واشتراك لكل محل وفرع، وسجل التجديدات. تُطبَّق مرة واحدة في Console قاعدة D1.
alter table shops add column sub_until integer;
alter table shops add column sub_plan text;
create table if not exists settings (
  key text primary key,
  value text not null
);
create table if not exists sub_payments (
  id text primary key,
  shop_id text not null references shops(id) on delete cascade,
  months integer not null check (months between 1 and 36),
  amount real not null,
  until integer not null,
  admin_id text,
  at integer not null
);
create index if not exists sub_payments_shop_idx on sub_payments (shop_id, at);
