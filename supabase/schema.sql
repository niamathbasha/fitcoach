-- FitCoach Hardened Supabase PostgreSQL Schema + Strict Row-Level Security (RLS)
-- Paste this entire script into: Supabase Dashboard -> SQL Editor -> New Query -> Run

-- 1. User Profiles (extends auth.users)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  name text not null default 'Athlete' check (char_length(name) between 1 and 80),
  settings jsonb not null default '{"unit":"lb","theme":"dark","defaultRestSec":90,"soundEnabled":true,"bodyWeightLb":175,"weeklyGoal":4}'::jsonb,
  created_at timestamptz not null default now()
);

-- 2. Gym Profiles
create table if not exists public.gym_profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  is_active boolean not null default false,
  equipment jsonb not null default '[]'::jsonb check (jsonb_typeof(equipment) = 'array'),
  split_preference text not null default 'fresh_muscles' check (split_preference in ('fresh_muscles','push','pull','legs','upper','lower','full_body','custom')),
  goal text not null default 'hypertrophy' check (goal in ('hypertrophy','strength','muscle_tone','athletic','weight_loss')),
  experience text not null default 'intermediate' check (experience in ('beginner','intermediate','advanced')),
  duration_min integer not null default 45 check (duration_min between 10 and 240),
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
  title text not null check (char_length(title) between 1 and 120),
  split_type text not null check (char_length(split_type) between 1 and 40),
  started_at bigint not null,
  completed_at bigint not null,
  duration_sec integer not null default 0 check (duration_sec between 0 and 86400),
  total_volume double precision not null default 0 check (total_volume >= 0),
  total_sets integer not null default 0 check (total_sets >= 0),
  total_reps integer not null default 0 check (total_reps >= 0),
  perceived_exertion integer not null default 7 check (perceived_exertion between 1 and 10),
  notes text not null default '' check (char_length(notes) <= 2000),
  exercises jsonb not null default '[]'::jsonb check (jsonb_typeof(exercises) = 'array'),
  prs jsonb not null default '[]'::jsonb check (jsonb_typeof(prs) = 'array')
);

create index if not exists idx_workout_sessions_user_completed
  on public.workout_sessions(user_id, completed_at desc);

-- 4. Saved Reusable Routines
create table if not exists public.saved_routines (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  description text not null default '' check (char_length(description) <= 240),
  exercises jsonb not null default '[]'::jsonb check (jsonb_typeof(exercises) = 'array'),
  created_at bigint not null default (extract(epoch from now()) * 1000)::bigint
);

create index if not exists idx_saved_routines_user on public.saved_routines(user_id, created_at desc);

-- 5. Manual Muscle Recovery Overrides
create table if not exists public.muscle_overrides (
  user_id uuid not null references auth.users(id) on delete cascade,
  muscle_id text not null check (muscle_id in (
    'chest','shoulders','biceps','forearms','abs','upper_back','lats','lower_back',
    'traps','triceps','quads','hamstrings','glutes','calves','adductors','abductors'
  )),
  recovery_pct double precision not null check (recovery_pct between 0 and 100),
  updated_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  primary key (user_id, muscle_id)
);

-- 6. Exercise Generator Preferences (more / less / exclude)
create table if not exists public.exercise_preferences (
  user_id uuid not null references auth.users(id) on delete cascade,
  exercise_id text not null check (char_length(exercise_id) between 1 and 80),
  preference text not null check (preference in ('more','less','exclude')),
  updated_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  primary key (user_id, exercise_id)
);

-- 7. Body Weight Tracking
create table if not exists public.body_metrics (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  recorded_date text not null check (recorded_date ~ '^\d{4}-\d{2}-\d{2}$'),
  weight_lb double precision not null check (weight_lb between 40 and 900),
  created_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  unique (user_id, recorded_date)
);

-- 8. In-Progress Active Workout Sync
create table if not exists public.active_workouts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  workout jsonb,
  updated_at bigint not null default (extract(epoch from now()) * 1000)::bigint
);

-- ==================== REVOKE ANON ACCESS & ENFORCE RLS ====================
revoke all on public.profiles, public.gym_profiles, public.workout_sessions,
  public.saved_routines, public.muscle_overrides, public.exercise_preferences,
  public.body_metrics, public.active_workouts from anon;

grant select, insert, update, delete on public.gym_profiles, public.workout_sessions,
  public.saved_routines, public.muscle_overrides, public.exercise_preferences,
  public.body_metrics, public.active_workouts to authenticated;

grant select, insert, update on public.profiles to authenticated;

alter table public.profiles enable row level security;
alter table public.gym_profiles enable row level security;
alter table public.workout_sessions enable row level security;
alter table public.saved_routines enable row level security;
alter table public.muscle_overrides enable row level security;
alter table public.exercise_preferences enable row level security;
alter table public.body_metrics enable row level security;
alter table public.active_workouts enable row level security;

-- Force RLS even for table owners in non-superuser contexts
alter table public.profiles force row level security;
alter table public.gym_profiles force row level security;
alter table public.workout_sessions force row level security;
alter table public.saved_routines force row level security;
alter table public.muscle_overrides force row level security;
alter table public.exercise_preferences force row level security;
alter table public.body_metrics force row level security;
alter table public.active_workouts force row level security;

-- Profiles: granular SELECT / INSERT / UPDATE (authenticated only)
drop policy if exists "Users manage own profile" on public.profiles;
drop policy if exists "Users read own profile" on public.profiles;
drop policy if exists "Users insert own profile" on public.profiles;
drop policy if exists "Users update own profile" on public.profiles;

create policy "Users read own profile" on public.profiles
  for select to authenticated using (auth.uid() = id);
create policy "Users insert own profile" on public.profiles
  for insert to authenticated with check (auth.uid() = id);
create policy "Users update own profile" on public.profiles
  for update to authenticated using (auth.uid() = id) with check (auth.uid() = id);

drop policy if exists "Users manage own gym profiles" on public.gym_profiles;
create policy "Users manage own gym profiles" on public.gym_profiles
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "Users manage own workouts" on public.workout_sessions;
create policy "Users manage own workouts" on public.workout_sessions
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "Users manage own routines" on public.saved_routines;
create policy "Users manage own routines" on public.saved_routines
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "Users manage own muscle overrides" on public.muscle_overrides;
create policy "Users manage own muscle overrides" on public.muscle_overrides
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "Users manage own exercise preferences" on public.exercise_preferences;
create policy "Users manage own exercise preferences" on public.exercise_preferences
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "Users manage own body metrics" on public.body_metrics;
create policy "Users manage own body metrics" on public.body_metrics
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "Users manage own active workout" on public.active_workouts;
create policy "Users manage own active workout" on public.active_workouts
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Prevent users from spoofing their profile email or created_at directly
create or replace function public.protect_profile_immutable_fields()
returns trigger
language plpgsql
as $$
begin
  new.email := old.email;
  new.created_at := old.created_at;
  return new;
end;
$$;

drop trigger if exists trg_protect_profile_fields on public.profiles;
create trigger trg_protect_profile_fields
  before update on public.profiles
  for each row execute procedure public.protect_profile_immutable_fields();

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
    left(coalesce(nullif(trim(new.raw_user_meta_data->>'name'), ''), 'Athlete'), 80)
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

revoke execute on function public.handle_new_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();
