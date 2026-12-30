-- يُطبَّق مرة واحدة على قاعدة D1 الموجودة (Console في لوحة Cloudflare): محفظة أبل.
alter table cards add column apple_updated integer not null default 0;
create table if not exists apple_regs (device text not null, card_id text not null references cards(id) on delete cascade, push_token text not null, primary key (device, card_id));
create index if not exists apple_regs_card_idx on apple_regs (card_id);
