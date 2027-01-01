create table if not exists shops (
  id text primary key,
  slug text not null unique,
  name text not null,
  password_hash text not null,
  timezone text not null default 'Asia/Riyadh',
  day_start_hour integer not null default 5 check (day_start_hour between 0 and 23),
  stamp_goal integer not null default 10 check (stamp_goal between 1 and 100),
  late_minutes integer not null default 15 check (late_minutes between 1 and 600),
  failed_logins integer not null default 0,
  locked_until integer not null default 0,
  lat real check (lat is null or lat between -90 and 90),
  lng real check (lng is null or lng between -180 and 180),
  welcome text check (welcome is null or length(welcome) between 1 and 80),
  loyalty integer not null default 0,
  reward text check (reward is null or length(reward) between 1 and 60),
  loyalty_days integer check (loyalty_days is null or loyalty_days between 1 and 365),
  logo text,
  category_id text,
  ready_text text check (ready_text is null or length(ready_text) between 1 and 40),
  org_id text references shops(id),
  thanks text check (thanks is null or length(thanks) between 1 and 120),
  sub_until integer,
  sub_plan text check (sub_plan is null or sub_plan in ('paid', 'free')),
  loyalty_off integer not null default 0
);
create table if not exists counters (
  shop_id text not null references shops(id) on delete cascade,
  business_day text not null,
  last_number integer not null,
  primary key (shop_id, business_day)
);
create table if not exists cards (
  id text primary key,
  shop_id text not null references shops(id) on delete cascade,
  device_id text not null,
  token text not null unique,
  stamps integer not null default 0 check (stamps >= 0),
  google_saved integer not null default 0,
  apple_updated integer not null default 0,
  stamps_since integer,
  unique (shop_id, device_id)
);
create table if not exists orders (
  id text primary key,
  shop_id text not null references shops(id) on delete cascade,
  business_day text not null,
  number integer not null,
  token text not null unique,
  card_id text references cards(id) on delete set null,
  status text not null default 'preparing'
    check (status in ('preparing', 'ready', 'picked_up', 'cancelled', 'expired')),
  remind_count integer not null default 0,
  created_at integer not null,
  ready_at integer,
  picked_at integer,
  invoice text check (invoice is null or length(invoice) between 1 and 20),
  unique (shop_id, business_day, number)
);
create index if not exists orders_open_idx on orders (shop_id, status);
create index if not exists orders_card_idx on orders (card_id, created_at);
create table if not exists push_subs (
  endpoint text primary key,
  card_id text not null references cards(id) on delete cascade,
  p256dh text not null,
  auth text not null
);
create index if not exists cards_device_idx on cards (device_id);
create index if not exists push_subs_card_idx on push_subs (card_id);
create table if not exists apple_regs (
  device text not null,
  card_id text not null references cards(id) on delete cascade,
  push_token text not null,
  primary key (device, card_id)
);
create index if not exists apple_regs_card_idx on apple_regs (card_id);
create table if not exists ratings (
  order_id text primary key references orders(id) on delete cascade,
  shop_id text not null references shops(id) on delete cascade,
  stars integer not null check (stars between 1 and 5),
  note text check (note is null or length(note) between 1 and 200),
  at integer not null
);
create index if not exists ratings_shop_idx on ratings(shop_id, at);
create table if not exists categories (
  id text primary key,
  name text not null unique check (length(name) between 1 and 40),
  ready_text text check (ready_text is null or length(ready_text) between 1 and 40),
  sort integer not null default 0
);
create table if not exists admins (
  id text primary key,
  username text not null unique,
  name text not null,
  password_hash text not null,
  role text not null check (role in ('supervisor', 'operator')),
  failed_logins integer not null default 0,
  locked_until integer not null default 0
);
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
create table if not exists customers (
  device_id text primary key,
  code text not null unique,
  phone text check (phone is null or length(phone) between 9 and 16),
  apple_updated integer not null default 0,
  google_saved integer not null default 0,
  created_at integer not null
);
create table if not exists customer_subs (
  endpoint text primary key,
  device_id text not null references customers(device_id) on delete cascade,
  p256dh text not null,
  auth text not null
);
create index if not exists customers_phone_idx on customers (phone);
create index if not exists customer_subs_device_idx on customer_subs (device_id);
create table if not exists apple_me_regs (
  device text not null,
  customer text not null references customers(device_id) on delete cascade,
  push_token text not null,
  primary key (device, customer)
);
create index if not exists apple_me_regs_customer_idx on apple_me_regs (customer);
