create extension if not exists pgcrypto;
create table if not exists public.profiles(
 id uuid primary key references auth.users(id) on delete cascade,
 full_name text,email text,role text not null default 'customer' check(role in('admin','recruiter','customer')),
 referral_code text unique,referred_by uuid references public.profiles(id) on delete set null,
 commission_type text not null default 'none' check(commission_type in('none','fixed','percent')),
 commission_value numeric(12,2) not null default 0 check(commission_value>=0),
 is_active boolean not null default true,created_at timestamptz not null default now()
);
create table if not exists public.purchases(
 id uuid primary key default gen_random_uuid(),customer_id uuid not null references public.profiles(id),
 recruiter_id uuid not null references public.profiles(id),product_name text not null,
 amount_zar numeric(12,2) not null check(amount_zar>0),commission_zar numeric(12,2) not null default 0,
 payment_reference text,confirmed_at timestamptz not null default now(),created_at timestamptz not null default now()
);
create index if not exists profiles_referrer_idx on public.profiles(referred_by);
create index if not exists purchases_recruiter_idx on public.purchases(recruiter_id);
create or replace function public.new_profile_from_auth() returns trigger language plpgsql security definer set search_path=public as $$
declare refid uuid; code text;
begin
 code:=nullif(new.raw_user_meta_data->>'referral_code','');
 if code is not null then select id into refid from public.profiles where referral_code=code and role='recruiter' and is_active=true; end if;
 insert into public.profiles(id,full_name,email,role,referred_by) values(new.id,coalesce(new.raw_user_meta_data->>'full_name',''),new.email,'customer',refid) on conflict(id) do nothing;
 return new;
end $$;
drop trigger if exists auth_user_profile on auth.users;
create trigger auth_user_profile after insert on auth.users for each row execute procedure public.new_profile_from_auth();
create or replace function public.calc_commission() returns trigger language plpgsql security definer set search_path=public as $$
declare t text; v numeric;
begin select commission_type,commission_value into t,v from public.profiles where id=new.recruiter_id and role='recruiter';
 if t='fixed' then new.commission_zar:=v; elsif t='percent' then new.commission_zar:=round(new.amount_zar*v/100,2); else new.commission_zar:=0; end if; return new;
end $$;
drop trigger if exists purchase_commission on public.purchases;
create trigger purchase_commission before insert on public.purchases for each row execute procedure public.calc_commission();
create or replace function public.is_admin() returns boolean language sql stable security definer set search_path=public as $$
 select exists(select 1 from public.profiles where id=auth.uid() and role='admin');
$$;
alter table public.profiles enable row level security;
alter table public.purchases enable row level security;
drop policy if exists profile_read on public.profiles;
create policy profile_read on public.profiles for select to authenticated using(id=auth.uid() or public.is_admin() or referred_by=auth.uid());
drop policy if exists profile_admin_update on public.profiles;
create policy profile_admin_update on public.profiles for update to authenticated using(public.is_admin()) with check(public.is_admin());
drop policy if exists purchase_admin_read on public.purchases;
create policy purchase_admin_read on public.purchases for select to authenticated using(public.is_admin());
drop policy if exists purchase_recruiter_read on public.purchases;
create policy purchase_recruiter_read on public.purchases for select to authenticated using(recruiter_id=auth.uid());
drop policy if exists purchase_admin_insert on public.purchases;
create policy purchase_admin_insert on public.purchases for insert to authenticated with check(public.is_admin());
-- No client insert or role-change policy on profiles. Auth trigger and Edge Function create profiles.
