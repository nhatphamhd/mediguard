-- Compatibility fields used by the existing MediGuard medicines API.
alter table public.medicines add column if not exists unit_price numeric(16,2);
alter table public.medicines add column if not exists expiry_date date;
alter table public.medicines add column if not exists clc_group varchar(120);
alter table public.medicines add column if not exists condition_note varchar(500);
alter table public.medicines add column if not exists bv_stock_opening numeric(16,3) not null default 0;
alter table public.medicines add column if not exists nt_stock_opening numeric(16,3) not null default 0;
alter table public.medicines add column if not exists bv_stock_closing numeric(16,3) not null default 0;
alter table public.medicines add column if not exists nt_stock_closing numeric(16,3) not null default 0;

create index if not exists idx_medicines_expiry on public.medicines(expiry_date);
create index if not exists idx_medicines_group on public.medicines(clc_group);
