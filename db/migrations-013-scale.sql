-- البحث عن بطاقات الجوال دون المرور على كل العملاء (يلزم مع كثرة العملاء)
create index if not exists cards_device_idx on cards (device_id);
