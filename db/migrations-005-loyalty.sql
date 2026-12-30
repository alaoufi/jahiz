-- بطاقة الولاء (عدد الطلبات والمكافأة والمدة)، وشعار المحل ونشاطه، وتصنيف الأنشطة. تُطبَّق مرة واحدة في Console قاعدة D1.
alter table shops add column loyalty integer not null default 0;
alter table shops add column reward text;
alter table shops add column loyalty_days integer;
alter table cards add column stamps_since integer;
alter table shops add column logo text;
alter table shops add column category_id text;
create table if not exists categories (
  id text primary key,
  name text not null unique check (length(name) between 1 and 40),
  ready_text text check (ready_text is null or length(ready_text) between 1 and 40),
  sort integer not null default 0
);
