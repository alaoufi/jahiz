-- أعضاء الإدارة العامة (مشرف ومشغّل)، وفروع المنشأة (org_id يشير للمنشأة الرئيسية). تُطبَّق مرة واحدة في Console قاعدة D1.
create table if not exists admins (id text primary key, username text not null unique, name text not null, password_hash text not null, role text not null check (role in ('supervisor', 'operator')), failed_logins integer not null default 0, locked_until integer not null default 0);
alter table shops add column org_id text;
