-- OCR Batch 50 — Phase 3: VietQR Payments (SePay), Credit Packs & Pro Expiration
-- Run this SQL in Supabase SQL Editor after 001_init_profiles_and_quota.sql

-- 1. Track Pro subscription expiration on profiles
alter table public.profiles
  add column if not exists pro_expires_at timestamptz;

-- 2. Payment orders table
create table if not exists public.payment_orders (
  id uuid primary key default gen_random_uuid(),
  order_code text not null unique,
  user_id uuid not null references auth.users(id) on delete cascade,
  package_id text not null check (package_id in ('pro_monthly', 'credits_100')),
  amount_vnd integer not null check (amount_vnd > 0),
  status text not null default 'pending' check (status in ('pending', 'paid', 'expired', 'cancelled')),
  provider_tx_id text,
  paid_at timestamptz,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_payment_orders_user_created
  on public.payment_orders (user_id, created_at desc);

create index if not exists idx_payment_orders_code
  on public.payment_orders (order_code);

-- 3. Enable RLS: users can ONLY view their own payment orders
alter table public.payment_orders enable row level security;

drop policy if exists "Users can view own payment orders" on public.payment_orders;
create policy "Users can view own payment orders"
  on public.payment_orders
  for select
  using (auth.uid() = user_id);

-- 4. Update consume_ai_quota to automatically downgrade expired Pro subscriptions
create or replace function public.consume_ai_quota(
  p_user_id uuid,
  p_free_daily_limit integer default 10,
  p_pro_daily_limit integer default 200
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_profile public.profiles%rowtype;
  v_limit integer;
  v_used_credit boolean := false;
begin
  select * into v_profile
  from public.profiles
  where id = p_user_id
  for update;

  if not found then
    insert into public.profiles (id)
    values (p_user_id)
    returning * into v_profile;
  end if;

  -- Automatically revert Pro to Free if subscription expired
  if v_profile.plan = 'pro' and v_profile.pro_expires_at is not null and v_profile.pro_expires_at < now() then
    v_profile.plan := 'free';
  end if;

  -- Reset daily counter if new UTC day
  if v_profile.daily_reset_at < current_date then
    v_profile.daily_ai_used := 0;
    v_profile.daily_reset_at := current_date;
  end if;

  v_limit := case when v_profile.plan = 'pro' then p_pro_daily_limit else p_free_daily_limit end;

  if v_profile.daily_ai_used < v_limit then
    v_profile.daily_ai_used := v_profile.daily_ai_used + 1;
  elsif v_profile.credits > 0 then
    v_profile.credits := v_profile.credits - 1;
    v_used_credit := true;
  else
    update public.profiles
    set plan = v_profile.plan,
        daily_ai_used = v_profile.daily_ai_used,
        daily_reset_at = v_profile.daily_reset_at,
        updated_at = now()
    where id = p_user_id;

    return jsonb_build_object(
      'allowed', false,
      'plan', v_profile.plan,
      'dailyUsed', v_profile.daily_ai_used,
      'dailyLimit', v_limit,
      'credits', v_profile.credits,
      'usedCredit', false
    );
  end if;

  update public.profiles
  set plan = v_profile.plan,
      daily_ai_used = v_profile.daily_ai_used,
      daily_reset_at = v_profile.daily_reset_at,
      credits = v_profile.credits,
      updated_at = now()
  where id = p_user_id;

  return jsonb_build_object(
    'allowed', true,
    'plan', v_profile.plan,
    'dailyUsed', v_profile.daily_ai_used,
    'dailyLimit', v_limit,
    'credits', v_profile.credits,
    'usedCredit', v_used_credit
  );
end;
$$;

-- 5. Atomic & idempotent payment completion RPC (called by SePay webhook on Cloudflare Worker)
create or replace function public.complete_payment_order(
  p_order_code text,
  p_amount_vnd integer,
  p_provider_tx_id text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.payment_orders%rowtype;
  v_new_expiry timestamptz;
begin
  select * into v_order
  from public.payment_orders
  where order_code = upper(trim(p_order_code))
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'reason', 'order_not_found');
  end if;

  if v_order.status = 'paid' then
    return jsonb_build_object(
      'ok', true,
      'alreadyPaid', true,
      'userId', v_order.user_id,
      'packageId', v_order.package_id
    );
  end if;

  if p_amount_vnd < v_order.amount_vnd then
    return jsonb_build_object(
      'ok', false,
      'reason', 'insufficient_amount',
      'expected', v_order.amount_vnd,
      'received', p_amount_vnd
    );
  end if;

  update public.payment_orders
  set status = 'paid',
      paid_at = now(),
      provider_tx_id = coalesce(p_provider_tx_id, provider_tx_id)
  where id = v_order.id;

  -- Ensure profile row exists
  insert into public.profiles (id)
  values (v_order.user_id)
  on conflict (id) do nothing;

  if v_order.package_id = 'pro_monthly' then
    update public.profiles
    set plan = 'pro',
        pro_expires_at = greatest(coalesce(pro_expires_at, now()), now()) + interval '30 days',
        updated_at = now()
    where id = v_order.user_id
    returning pro_expires_at into v_new_expiry;
  elsif v_order.package_id = 'credits_100' then
    update public.profiles
    set credits = credits + 100,
        updated_at = now()
    where id = v_order.user_id;
  end if;

  return jsonb_build_object(
    'ok', true,
    'alreadyPaid', false,
    'userId', v_order.user_id,
    'packageId', v_order.package_id,
    'proExpiresAt', v_new_expiry
  );
end;
$$;

revoke all on function public.complete_payment_order(text, integer, text) from public;
grant execute on function public.complete_payment_order(text, integer, text) to service_role;
