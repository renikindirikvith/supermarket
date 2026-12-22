-- Run once after the existing FreshMart schema to enable customer profile sync.
-- Customer passwords remain managed by Supabase Auth; this table stores profile details only.

alter table public.profiles add column if not exists full_name text;
alter table public.profiles add column if not exists phone text;

grant select on table public.profiles to authenticated;
grant update (full_name, phone) on table public.profiles to authenticated;

drop policy if exists "Users can read own profile or admins can read profiles" on public.profiles;
create policy "Users can read own profile or admins can read profiles"
  on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select private.is_freshmart_admin()));

drop policy if exists "Users can update own profile details" on public.profiles;
create policy "Users can update own profile details"
  on public.profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- Link signed-in customer orders to their Auth account and allow them to read only their own.
alter table public.orders add column if not exists customer_id uuid references auth.users(id) on delete set null;
alter table public.orders add column if not exists items_summary text not null default '';
alter table public.orders alter column delivery_slot drop not null;
create index if not exists orders_customer_created_idx on public.orders (customer_id, created_at desc);

grant insert (number, customer_name, customer_phone, delivery_address, delivery_slot, customer_id, items_summary, items, total, status)
  on table public.orders to anon, authenticated;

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
