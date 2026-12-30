-- استثناء فروع من بطاقة الولاء (1 = الفرع لا يضيف أختامًا ولا يصرف). تُطبَّق مرة واحدة في Console قاعدة D1.
alter table shops add column loyalty_off integer not null default 0;
