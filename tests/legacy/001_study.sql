-- Supabase SQL Editor · 1/2. 전용 스키마와 공개 다이어리용 RPC 한 개.
begin;
create schema if not exists study6;
revoke all on schema study6 from public;
set local search_path = study6, pg_catalog;

create table if not exists plans (
 id uuid primary key default gen_random_uuid(),
 title varchar(120) not null check (btrim(title)<>''),
 starts date not null, ends date not null check (ends>=starts),
 priority smallint not null check(priority between 1 and 3),
 goal varchar(500) not null check(btrim(goal)<>''),
 minutes integer not null check(minutes between 1 and 100000),
 created timestamptz not null default now()
);
create table if not exists plan_versions (
 id uuid primary key default gen_random_uuid(),
 plan_id uuid not null references plans,
 original jsonb not null, created timestamptz not null default now()
);
create table if not exists tasks (
 id uuid primary key default gen_random_uuid(),
 plan_id uuid not null references plans,
 title varchar(160) not null check(btrim(title)<>''),
 due date not null, priority smallint not null check(priority between 1 and 3),
 tag varchar(50) not null default '',
 minutes integer not null check(minutes between 1 and 10080),
 done boolean not null default false, deleted timestamptz, created timestamptz not null default now()
);
create table if not exists execution_logs (
 id uuid primary key default gen_random_uuid(),
 task_id uuid not null references tasks, started timestamptz not null, ended timestamptz not null,
 minutes integer generated always as (greatest(1, round(extract(epoch from ended-started)/60)::integer)) stored,
 reason varchar(500) not null default '', note varchar(500) not null default '',
 check (ended>started and ended-started<=interval '24 hours')
);
create table if not exists completion_events (
 id uuid primary key default gen_random_uuid(), task_id uuid not null references tasks,
 created timestamptz not null default now(), undone timestamptz
);
create unique index if not exists only_one_active on completion_events(task_id) where undone is null;
create table if not exists reviews (
 id uuid primary key default gen_random_uuid(), plan_id uuid not null references plans,
 next_id uuid not null unique references plans, improvement varchar(500) not null check(btrim(improvement)<>''),
 from_day date, to_day date, created timestamptz not null default now(),
 check(plan_id<>next_id and (from_day is null or to_day is null or from_day<=to_day))
);
create index if not exists task_plan on tasks(plan_id,due);
create index if not exists log_task on execution_logs(task_id);
alter table plans enable row level security;
alter table plan_versions enable row level security;
alter table tasks enable row level security;
alter table execution_logs enable row level security;
alter table completion_events enable row level security;
alter table reviews enable row level security;

-- 상태 변경과 결과 조회를 한 트랜잭션으로 처리한다. 사용자 입력은 SQL로 실행하지 않는다.
create or replace function public.study6_diary(op text, data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, study6
set timezone = 'UTC'
as $body$
declare
 target uuid := (data->>'id')::uuid;
 pid uuid := (data->>'plan_id')::uuid;
 request_id uuid := (data->>'request_id')::uuid;
 made uuid;
 old_plan plans%rowtype;
begin
 if length(data::text)>10000 then raise exception 'too large'; end if;
 case op
 when 'read' then null;
 when 'plan','next' then
   if target is null then
     insert into plans(title,starts,ends,priority,goal,minutes)
       values(trim(data->>'title'),(data->>'starts')::date,(data->>'ends')::date,
        (data->>'priority')::int,trim(data->>'goal'),(data->>'minutes')::int) returning id into made;
     if op='next' then
       insert into reviews(plan_id,next_id,improvement,from_day,to_day)
         values(pid,made,trim(data->>'improvement'),nullif(data->>'from_day','')::date,nullif(data->>'to_day','')::date);
     end if;
   else
     select * into strict old_plan from plans where id=target for update;
     insert into plan_versions(plan_id,original) values(target,to_jsonb(old_plan));
     update plans set title=trim(data->>'title'),starts=(data->>'starts')::date,ends=(data->>'ends')::date,
       priority=(data->>'priority')::int,goal=trim(data->>'goal'),minutes=(data->>'minutes')::int where id=target;
   end if;
 when 'task' then
   if target is null then
     insert into tasks(plan_id,title,due,priority,tag,minutes)
       values(pid,trim(data->>'title'),(data->>'due')::date,(data->>'priority')::int,coalesce(data->>'tag',''),(data->>'minutes')::int);
   else
     update tasks set title=trim(data->>'title'),due=(data->>'due')::date,priority=(data->>'priority')::int,
       tag=coalesce(data->>'tag',''), minutes=(data->>'minutes')::int where id=target and deleted is null;
     if not found then raise exception 'task missing'; end if;
   end if;
 when 'delete' then
   update tasks set deleted=now() where id=target and deleted is null;
 when 'complete','undo' then
   perform 1 from tasks where id=target and deleted is null for update;
   if not found then raise exception 'task missing'; end if;
   if op='complete' then
     if request_id is null then raise exception 'missing request id'; end if;
     insert into completion_events(id,task_id) values(request_id,target) on conflict do nothing;
     if found then update tasks set done=true where id=target; end if;
   else
     update completion_events set undone=now() where task_id=target and undone is null;
     update tasks set done=false where id=target;
   end if;
 when 'log' then
   perform 1 from tasks where id=target and deleted is null for update;
   if not found or request_id is null then raise exception 'missing task or request id'; end if;
   if (data->>'ended')::timestamptz>clock_timestamp()+interval '1 minute' then raise exception 'future time'; end if;
   insert into execution_logs(id,task_id,started,ended,reason,note)
    values(request_id,target,(data->>'started')::timestamptz,(data->>'ended')::timestamptz,
       trim(coalesce(data->>'reason','')),trim(coalesce(data->>'note',''))) on conflict(id) do nothing;
 else raise exception 'unknown command';
 end case;
 return jsonb_build_object('made',made,
   'plans', coalesce((select jsonb_agg(p order by created desc,id) from plans p),'[]'),
   'tasks', coalesce((select jsonb_agg(t order by due,created,id) from tasks t),'[]'),
   'versions',coalesce((select jsonb_agg(v order by created desc,id) from plan_versions v),'[]'),
   'logs',coalesce((select jsonb_agg(l order by started desc,id) from execution_logs l),'[]'),
   'events',coalesce((select jsonb_agg(e order by created desc,id) from completion_events e),'[]'),
   'reviews',coalesce((select jsonb_agg(r order by created desc,id) from reviews r),'[]'));
end
$body$;
revoke all on function public.study6_diary(text,jsonb) from public;
-- Supabase 공개 키는 정해진 함수만 호출한다. 로컬 PostgreSQL에는 anon 역할이 없다.
do $$ begin
 if exists(select 1 from pg_roles where rolname='anon') then
   revoke all on schema study6 from anon, authenticated;
   revoke all on all tables in schema study6 from anon, authenticated;
   revoke all on function public.study6_diary(text,jsonb) from authenticated;
   grant execute on function public.study6_diary(text,jsonb) to anon;
 end if;
end $$;
commit;
