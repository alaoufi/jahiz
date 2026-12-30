-- موقع المحل ورسالة الترحيب (تُطبَّق مرة واحدة في Console قاعدة D1)
alter table shops add column lat real;
alter table shops add column lng real;
alter table shops add column welcome text;
