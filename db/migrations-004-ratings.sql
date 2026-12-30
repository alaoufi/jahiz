-- تقييم العميل الاختياري بعد الاستلام (يُطبَّق مرة واحدة في Console قاعدة D1)
create table if not exists ratings (
  order_id text primary key references orders(id) on delete cascade,
  shop_id text not null references shops(id) on delete cascade,
  stars integer not null check (stars between 1 and 5),
  note text check (note is null or length(note) between 1 and 200),
  at integer not null
);
create index if not exists ratings_shop_idx on ratings(shop_id, at);
