-- FOUR — EMBEDDED: 40% recruiter commission migration
-- Run in Supabase SQL Editor for the same project used by the portal.
-- This changes existing recruiter commission settings to 40%.

begin;

alter table public.profiles
  add column if not exists commission_type text not null default 'none',
  add column if not exists commission_value numeric(12,2) not null default 0;

update public.profiles
set commission_type = 'percent',
    commission_value = 40
where role = 'recruiter';

create or replace function public.calc_commission()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  t text;
  v numeric;
  recruiter_active boolean;
begin
  select commission_type, commission_value, is_active
    into t, v, recruiter_active
    from public.profiles
   where id = new.recruiter_id
     and role = 'recruiter';

  if not found then
    raise exception 'The selected recruiter does not exist.';
  end if;

  if recruiter_active is distinct from true then
    raise exception 'The selected recruiter account is not active.';
  end if;

  if t = 'percent' then
    new.commission_zar := round(new.amount_zar * v / 100, 2);
  elsif t = 'fixed' then
    new.commission_zar := v;
  else
    new.commission_zar := 0;
  end if;

  return new;
end;
$$;

drop trigger if exists purchase_commission on public.purchases;
create trigger purchase_commission
before insert or update of amount_zar, recruiter_id
on public.purchases
for each row execute procedure public.calc_commission();

-- Recalculate commission on previously recorded sales so existing recruiter
-- sales reflect the new 40% rate. Only rows tied to a recruiter are updated.
update public.purchases p
set commission_zar = round(p.amount_zar * 0.40, 2)
from public.profiles r
where r.id = p.recruiter_id
  and r.role = 'recruiter';

commit;
