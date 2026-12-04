-- OCR Batch 50 — Phase 2: User Profiles, Atomic AI Quota & Anonymized Usage Logs
-- Run this SQL in Supabase SQL Editor (https://supabase.com/dashboard)

-- 1. Profiles table linked to auth.users
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  full_name text,
  avatar_url text,
  plan text not null default 'free' check (plan in ('free', 'pro')),
  daily_ai_used integer not null default 0,
  daily_reset_at date not null default current_date,
  credits integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Anonymized usage logs (NEVER store raw images or extracted text for user privacy)
create table if not exists public.ocr_usage_logs (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users(id) on delete set null,
  doc_type text not null default 'general',
  model text not null,
  status text not null check (status in ('ok', 'error')),
  duration_ms integer,
  created_at timestamptz not null default now()
);

create index if not exists idx_ocr_usage_logs_user_created
  on public.ocr_usage_logs (user_id, created_at desc);

-- 3. Enable Row Level Security (RLS)
alter table public.profiles enable row level security;
alter table public.ocr_usage_logs enable row level security;

-- Users can only read their own profile; updates happen strictly via server/RPC
drop policy if exists "Users can view own profile" on public.profiles;
create policy "Users can view own profile"
  on public.profiles
  for select
  using (auth.uid() = id);

drop policy if exists "Users can view own usage logs" on public.ocr_usage_logs;
create policy "Users can view own usage logs"
  on public.ocr_usage_logs
  for select
  using (auth.uid() = user_id);

-- 4. Auto-create profile when a new user signs up (Google / Email)
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name, avatar_url)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name'),
    new.raw_user_meta_data ->> 'avatar_url'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 5. Atomic quota check & consume RPC (safe under concurrent batch OCR workers)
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
  -- Lock user row for update to prevent concurrent batch race conditions
  select * into v_profile
  from public.profiles
  where id = p_user_id
  for update;

  if not found then
    insert into public.profiles (id)
    values (p_user_id)
    returning * into v_profile;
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
    -- Persist daily reset if it happened
    update public.profiles
    set daily_ai_used = v_profile.daily_ai_used,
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
  set daily_ai_used = v_profile.daily_ai_used,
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

-- Restrict RPC execution to service_role only (called by Cloudflare Worker)
revoke all on function public.consume_ai_quota(uuid, integer, integer) from public;
grant execute on function public.consume_ai_quota(uuid, integer, integer) to service_role;
