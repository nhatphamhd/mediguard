-- Make the CLC stock snapshot date-aware.
-- The imported CLC sheet represents the 15/11/2026 opening snapshot
-- and the 22/11/2026 closing snapshot.

alter table public.medicine_clc_tracking
  add column if not exists stock_opening_date date,
  add column if not exists stock_closing_date date;

update public.medicine_clc_tracking
set stock_opening_date = coalesce(stock_opening_date, date '2026-11-15'),
    stock_closing_date = coalesce(stock_closing_date, date '2026-11-22')
where stock_opening_date is null or stock_closing_date is null;

alter table public.medicines
  add column if not exists stock_opening_date date,
  add column if not exists stock_closing_date date;

update public.medicines
set stock_opening_date = coalesce(stock_opening_date, date '2026-11-15'),
    stock_closing_date = coalesce(stock_closing_date, date '2026-11-22')
where stock_opening_date is null or stock_closing_date is null;

-- Keep the main API table synchronized with the source CLC snapshot.
update public.medicines m
set stock_opening_date = t.stock_opening_date,
    stock_closing_date = t.stock_closing_date
from public.medicine_clc_tracking t
where t.medicine_code = m.code;

