-- Run once in Supabase SQL editor. Server-only tables: no client policies.
create table if not exists public.profiles (
 id uuid primary key references auth.users(id) on delete cascade,
 email text not null, role text not null default 'advocate' check(role in ('admin','advocate')),
 active boolean not null default true, created_at timestamptz not null default now()
);
create table if not exists public.jobs (
 id bigint generated always as identity primary key,
 requested_by uuid references public.profiles(id) on delete set null,
 from_year int not null check(from_year between 1950 and 2100),
 to_year int not null check(to_year between from_year and 2100),
 status text not null default 'queued' check(status in ('queued','running','completed','failed','paused','cancelled')),
 cancel_requested boolean not null default false,
 scanned bigint not null default 0, matched bigint not null default 0,
 points bigint not null default 0, errors bigint not null default 0,
 message text not null default '', created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(), lease_until timestamptz
);
create unique index if not exists jobs_single_active on public.jobs ((true)) where status in ('queued','running','paused');
create table if not exists public.archives (
 key text primary key, etag text not null, cursor int not null default 0,
 complete boolean not null default false, updated_at timestamptz not null default now()
);
create table if not exists public.review (
 id bigint generated always as identity primary key, source_key text not null unique,
 reason text not null, status text not null default 'pending' check(status in ('pending','reviewed')),
 updated_at timestamptz not null default now()
);
create table if not exists public.activity (
 id bigint generated always as identity primary key, user_id uuid references public.profiles(id) on delete set null,
 action text not null, created_at timestamptz not null default now()
);
create index if not exists activity_lookup on public.activity(user_id, action, created_at);
alter table public.profiles enable row level security;
alter table public.jobs enable row level security;
alter table public.archives enable row level security;
alter table public.review enable row level security;
alter table public.activity enable row level security;
revoke all on public.profiles,public.jobs,public.archives,public.review,public.activity from anon,authenticated;
create or replace function public.reserve_query(p_user uuid, p_limit int)
returns boolean language plpgsql security definer set search_path=public as $$
begin
 perform pg_advisory_xact_lock(hashtextextended(p_user::text,0));
 if (select count(*) from activity where user_id=p_user and action='research' and created_at>now()-interval '24 hours')>=p_limit then return false; end if;
 insert into activity(user_id,action) values(p_user,'research'); return true;
end $$;
create or replace function public.claim_job()
returns setof public.jobs language plpgsql security definer set search_path=public as $$
begin
 update jobs set status='cancelled',updated_at=now(),lease_until=null where cancel_requested and status in ('queued','paused','running') and (lease_until is null or lease_until<now());
 return query update jobs set status='running',lease_until=now()+interval '15 minutes',updated_at=now()
 where id=(select id from jobs where not cancel_requested and (status='queued' or (status='running' and lease_until<now())) order by id for update skip locked limit 1) returning *;
end $$;
revoke all on function public.reserve_query(uuid,int) from public,anon,authenticated;
revoke all on function public.claim_job() from public,anon,authenticated;
grant execute on function public.reserve_query(uuid,int),public.claim_job() to service_role;
-- After creating your first email/password user in Authentication > Users:
-- insert into public.profiles(id,email,role) select id,email,'admin' from auth.users where email='YOUR_EMAIL' on conflict(id) do update set role='admin',active=true;
