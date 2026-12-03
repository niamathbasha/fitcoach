-- FitCoach Supabase PostgreSQL Schema + Row-Level Security (RLS)
-- Paste this entire script into: Supabase Dashboard -> SQL Editor -> New Query -> Run

-- 1. User Profiles (extends auth.users)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  name text not null default 'Athlete',
  settings jsonb not null default '{"unit":"lb","theme":"dark","defaultRestSec":90,"soundEnabled":true,"bodyWeightLb":175,"weeklyGoal":4}'::jsonb,
  created_at timestamptz not null default now()
);

-- 2. Gym Profiles
create table if not exists public.gym_profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  is_active boolean not null default false,
  equipment jsonb not null default '[]'::jsonb,
  split_preference text not null default 'fresh_muscles',
  goal text not null default 'hypertrophy',
  experience text not null default 'intermediate',
  duration_min integer not null default 45,
  warmup_enabled boolean not null default true,
  supersets_enabled boolean not null default true,
  cardio_enabled boolean not null default false,
  created_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  updated_at bigint not null default (extract(epoch from now()) * 1000)::bigint
);

create index if not exists idx_gym_profiles_user on public.gym_profiles(user_id, created_at asc);

-- 3. Completed Workout Sessions
create table if not exists public.workout_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  gym_profile_id uuid references public.gym_profiles(id) on delete set null,
  title text not null,
  split_type text not null,
  started_at bigint not null,
  completed_at bigint not null,
  duration_sec integer not null default 0,
  total_volume double precision not null default 0,
  total_sets integer not null default 0,
  total_reps integer not null default 0,
  perceived_exertion integer not null default 7,
  notes text not null default '',
  exercises jsonb not null default '[]'::jsonb,
  prs jsonb not null default '[]'::jsonb
);

create index if not exists idx_workout_sessions_user_completed
  on public.workout_sessions(user_id, completed_at desc);

-- 4. Saved Reusable Routines
create table if not exists public.saved_routines (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  description text not null default '',
  exercises jsonb not null default '[]'::jsonb,
  created_at bigint not null default (extract(epoch from now()) * 1000)::bigint
);

create index if not exists idx_saved_routines_user on public.saved_routines(user_id, created_at desc);

-- 5. Manual Muscle Recovery Overrides
create table if not exists public.muscle_overrides (
  user_id uuid not null references auth.users(id) on delete cascade,
  muscle_id text not null,
  recovery_pct double precision not null,
  updated_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  primary key (user_id, muscle_id)
);

-- 6. Exercise Generator Preferences (more / less / exclude)
create table if not exists public.exercise_preferences (
  user_id uuid not null references auth.users(id) on delete cascade,
  exercise_id text not null,
  preference text not null,
  updated_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  primary key (user_id, exercise_id)
);

-- 7. Body Weight Tracking
create table if not exists public.body_metrics (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  recorded_date text not null,
  weight_lb double precision not null,
  created_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  unique (user_id, recorded_date)
);

-- 8. In-Progress Active Workout Sync
create table if not exists public.active_workouts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  workout jsonb,
  updated_at bigint not null default (extract(epoch from now()) * 1000)::bigint
);

-- ==================== ROW-LEVEL SECURITY (RLS) ====================
alter table public.profiles enable row level security;
alter table public.gym_profiles enable row level security;
alter table public.workout_sessions enable row level security;
alter table public.saved_routines enable row level security;
alter table public.muscle_overrides enable row level security;
alter table public.exercise_preferences enable row level security;
alter table public.body_metrics enable row level security;
alter table public.active_workouts enable row level security;

drop policy if exists "Users manage own profile" on public.profiles;
create policy "Users manage own profile" on public.profiles
  for all using (auth.uid() = id) with check (auth.uid() = id);

drop policy if exists "Users manage own gym profiles" on public.gym_profiles;
create policy "Users manage own gym profiles" on public.gym_profiles
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "Users manage own workouts" on public.workout_sessions;
create policy "Users manage own workouts" on public.workout_sessions
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "Users manage own routines" on public.saved_routines;
create policy "Users manage own routines" on public.saved_routines
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "Users manage own muscle overrides" on public.muscle_overrides;
create policy "Users manage own muscle overrides" on public.muscle_overrides
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "Users manage own exercise preferences" on public.exercise_preferences;
create policy "Users manage own exercise preferences" on public.exercise_preferences
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "Users manage own body metrics" on public.body_metrics;
create policy "Users manage own body metrics" on public.body_metrics
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "Users manage own active workout" on public.active_workouts;
create policy "Users manage own active workout" on public.active_workouts
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ==================== AUTO-CREATE PROFILE ON SIGNUP ====================
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, name)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(nullif(trim(new.raw_user_meta_data->>'name'), ''), 'Athlete')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- ==================== HELPFUL ADMIN QUERY ====================
-- Run this anytime in Supabase SQL Editor to see all registered users and their activity:
-- select p.email, p.name, p.created_at,
--        count(w.id) as total_workouts,
--        coalesce(sum(w.total_volume), 0) as lifetime_volume_lb
-- from public.profiles p
-- left join public.workout_sessions w on w.user_id = p.id
-- group by p.id
-- order by p.created_at desc;
