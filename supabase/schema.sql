-- FreshMart shared order storage and admin authorization
-- Run this in Supabase SQL Editor. Then create the admin Auth user and promote that user below.

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'customer' check (role in ('customer', 'admin')),
  full_name text,
  phone text,
  created_at timestamptz not null default now()
);

-- Safe to re-run when upgrading a project that already has profiles.
alter table public.profiles add column if not exists full_name text;
alter table public.profiles add column if not exists phone text;

create or replace function private.is_freshmart_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.role = 'admin'
  );
$$;
revoke all on function private.is_freshmart_admin() from public, anon;
grant execute on function private.is_freshmart_admin() to authenticated;

create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  number text not null unique,
  customer_name text not null check (length(trim(customer_name)) between 1 and 120),
  customer_phone text not null check (length(trim(customer_phone)) between 5 and 40),
  delivery_address text not null check (length(trim(delivery_address)) between 5 and 500),
  delivery_slot text check (delivery_slot is null or length(trim(delivery_slot)) between 1 and 120),
  customer_id uuid references auth.users(id) on delete set null,
  items_summary text not null default '',
  items jsonb not null check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) between 1 and 100),
  total numeric(12,2) not null check (total >= 0),
  status text not null default 'Pending' check (status in ('Pending','Confirmed','Processing','Packed','Out for delivery','Delivered','Completed','Cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists orders_created_at_desc_idx on public.orders (created_at desc);
create index if not exists orders_status_idx on public.orders (status);
alter table public.orders alter column delivery_slot drop not null;
alter table public.orders add column if not exists customer_id uuid references auth.users(id) on delete set null;
alter table public.orders add column if not exists items_summary text not null default '';
create index if not exists orders_customer_created_idx on public.orders (customer_id, created_at desc);

create or replace function private.set_order_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

 drop trigger if exists set_order_updated_at on public.orders;
create trigger set_order_updated_at before update on public.orders
for each row execute function private.set_order_updated_at();

alter table public.profiles enable row level security;
alter table public.orders enable row level security;
revoke all on table public.profiles from anon, authenticated;
revoke all on table public.orders from anon, authenticated;
grant select on table public.profiles to authenticated;
grant update (full_name, phone) on table public.profiles to authenticated;
grant insert (number, customer_name, customer_phone, delivery_address, delivery_slot, customer_id, items_summary, items, total, status) on public.orders to anon, authenticated;
grant select, update on table public.orders to authenticated;

drop policy if exists "Users can read own profile or admins can read profiles" on public.profiles;
create policy "Users can read own profile or admins can read profiles"
  on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select private.is_freshmart_admin()));

drop policy if exists "Users can update own profile details" on public.profiles;
create policy "Users can update own profile details"
  on public.profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- Customers may submit guest orders, or attach signed-in orders to their own account.
drop policy if exists "Visitors can submit pending orders" on public.orders;
create policy "Visitors can submit pending orders"
  on public.orders for insert to anon, authenticated
  with check (
    status = 'Pending'
    and number like 'FM-%'
    and jsonb_typeof(items) = 'array'
    and jsonb_array_length(items) > 0
    and (customer_id is null or customer_id = (select auth.uid()))
  );

drop policy if exists "Customers can read own orders" on public.orders;
create policy "Customers can read own orders"
  on public.orders for select to authenticated
  using (customer_id = (select auth.uid()));

-- Only users explicitly promoted in profiles can see and update any order.
drop policy if exists "Admins can read all orders" on public.orders;
create policy "Admins can read all orders"
  on public.orders for select to authenticated
  using ((select private.is_freshmart_admin()));

drop policy if exists "Admins can update orders" on public.orders;
create policy "Admins can update orders"
  on public.orders for update to authenticated
  using ((select private.is_freshmart_admin()))
  with check ((select private.is_freshmart_admin()));

-- Create a customer profile on Supabase Auth signup; role is always customer unless changed by SQL.
create or replace function private.handle_new_freshmart_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, role) values (new.id, 'customer') on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_freshmart on auth.users;
create trigger on_auth_user_created_freshmart
after insert on auth.users for each row execute function private.handle_new_freshmart_user();

insert into public.profiles (id, role)
select id, 'customer' from auth.users
on conflict (id) do nothing;

-- Enable Realtime for admin dashboard updates. Re-run only if the table is not already published.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'orders'
  ) then
    alter publication supabase_realtime add table public.orders;
  end if;
end
$$;

-- After creating the admin user in Supabase Authentication, grant that account admin role:
-- update public.profiles p set role = 'admin'
-- from auth.users u where p.id = u.id and lower(u.email) = lower('YOUR_ADMIN_EMAIL');
