-- Isolated T07 project. Do not run the T06 public fixtures.
create schema study7;
revoke all on schema study7 from public,anon;
grant usage on schema study7 to authenticated;
set local search_path = study7, pg_catalog;
create table account_security (
 owner_id uuid primary key references auth.users(id) on delete cascade,
 changed_at timestamptz not null
);
alter table account_security enable row level security;
create function study7.password_changed() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into study7.account_security values (new.id,clock_timestamp())
 on conflict(owner_id) do update set changed_at=excluded.changed_at;
 return new;
end $$;
revoke all on function study7.password_changed() from public,anon,authenticated;
create trigger password_rotated after update of encrypted_password on auth.users
 for each row when (old.encrypted_password is distinct from new.encrypted_password)
 execute function study7.password_changed();

create function study7.active_session() returns boolean language sql stable security definer set search_path='' as $$
 select exists(
  select 1 from auth.sessions s left join study7.account_security a on a.owner_id=s.user_id
  where s.user_id=auth.uid() and s.id=(auth.jwt()->>'session_id')::uuid
   and s.created_at>coalesce(a.changed_at,'-infinity'::timestamptz)
   and s.created_at>now()-interval '8 hours'
   and (s.not_after is null or s.not_after>now())
   and (auth.jwt()->>'exp')::bigint>extract(epoch from now())
   and coalesce((auth.jwt()->>'is_anonymous')::boolean,false)=false
 )
$$;
revoke all on function study7.active_session() from public,anon;
grant execute on function study7.active_session() to authenticated;
create table plans (
 owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 id uuid default gen_random_uuid(), primary key(owner_id,id),
 title varchar(120) not null check (btrim(title)<>''),
 starts date not null, ends date not null check (ends>=starts),
 priority smallint not null check(priority between 1 and 3),
 goal varchar(500) not null check(btrim(goal)<>''),
 minutes integer not null check(minutes between 1 and 100000),
 created timestamptz not null default now()
);
create table plan_versions (
 owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 id uuid default gen_random_uuid(), primary key(owner_id,id),
 plan_id uuid not null, foreign key(owner_id,plan_id) references plans(owner_id,id) on delete cascade,
 original jsonb not null, created timestamptz not null default now()
);
create table tasks (
 owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 id uuid default gen_random_uuid(), primary key(owner_id,id),
 plan_id uuid not null, foreign key(owner_id,plan_id) references plans(owner_id,id) on delete cascade,
 title varchar(160) not null check(btrim(title)<>''),
 due date not null, priority smallint not null check(priority between 1 and 3),
 tag varchar(50) not null default '',
 minutes integer not null check(minutes between 1 and 10080),
 done boolean not null default false, deleted timestamptz, created timestamptz not null default now()
);
create table execution_logs (
 owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 id uuid default gen_random_uuid(), primary key(owner_id,id),
 task_id uuid not null, foreign key(owner_id,task_id) references tasks(owner_id,id) on delete cascade, started timestamptz not null, ended timestamptz not null,
 minutes integer generated always as (greatest(1, round(extract(epoch from ended-started)/60)::integer)) stored,
 reason varchar(500) not null default '', note varchar(500) not null default '',
 check (ended>started and ended-started<=interval '24 hours')
);
create table completion_events (
 owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 id uuid default gen_random_uuid(), primary key(owner_id,id), task_id uuid not null, foreign key(owner_id,task_id) references tasks(owner_id,id) on delete cascade,
 created timestamptz not null default now(), undone timestamptz
);
create unique index only_one_active on completion_events(owner_id,task_id) where undone is null;
create table reviews (
 owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 id uuid default gen_random_uuid(), primary key(owner_id,id), plan_id uuid not null, foreign key(owner_id,plan_id) references plans(owner_id,id) on delete cascade,
 next_id uuid not null, unique(owner_id,next_id), foreign key(owner_id,next_id) references plans(owner_id,id) on delete cascade, improvement varchar(500) not null check(btrim(improvement)<>''),
 from_day date, to_day date, created timestamptz not null default now(),
 check(plan_id<>next_id and (from_day is null or to_day is null or from_day<=to_day))
);
create index task_plan on tasks(owner_id,plan_id,due);
create index log_task on execution_logs(owner_id,task_id);

create table timers (
 owner_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
 task_id uuid not null, started timestamptz not null default now(),
 foreign key(owner_id,task_id) references tasks(owner_id,id) on delete cascade
);
create table observations (
 owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 id uuid default gen_random_uuid(), primary key(owner_id,id),
 plan_id uuid not null, foreign key(owner_id,plan_id) references plans(owner_id,id) on delete cascade,
 question text not null check(length(trim(question)) between 1 and 300),
 before_rule text not null check(length(trim(before_rule)) between 1 and 300),
 metric text not null default '완료 과제 수', unit text not null default '개',
 formula text not null default 'distinct_completion_kst_v1', started timestamptz not null default clock_timestamp()
);
create table observation_days (
 owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 run_id uuid not null, foreign key(owner_id,run_id) references observations(owner_id,id) on delete cascade,
 id uuid default gen_random_uuid(), primary key(owner_id,id),
 seq int not null check(seq between 1 and 5), local_day date not null,
 task_ids uuid[] not null, total int generated always as (cardinality(task_ids)) stored,
 memo text not null check(length(trim(memo)) between 1 and 500), closed timestamptz not null,
 unique(owner_id,run_id,seq), unique(owner_id,run_id,local_day), unique(owner_id,run_id,id)
);
create table rule_changes (
 owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 run_id uuid not null, primary key(owner_id,run_id),
 d1 uuid not null, d2 uuid not null,
 foreign key(owner_id,run_id,d1) references observation_days(owner_id,run_id,id) on delete cascade,
 foreign key(owner_id,run_id,d2) references observation_days(owner_id,run_id,id) on delete cascade,
 after_rule text not null check(length(trim(after_rule)) between 1 and 300),
 reason text not null check(length(trim(reason)) between 1 and 500),
 changed timestamptz not null default clock_timestamp()
);
create table imports (
 owner_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
 imported timestamptz not null default now()
);
do $policies$
declare t text;
begin
 foreach t in array array['plans','plan_versions','tasks','execution_logs','completion_events','reviews','timers','observations','observation_days','rule_changes','imports'] loop
  execute format('alter table study7.%I enable row level security',t);
  execute format('create policy mine on study7.%I to authenticated using (owner_id=(select auth.uid()) and (select study7.active_session())) with check (owner_id=(select auth.uid()) and (select study7.active_session()))',t);
  execute format('grant select,insert on study7.%I to authenticated',t);
 end loop;
end $policies$;
grant update on plans,tasks,completion_events,timers to authenticated;
grant delete on timers to authenticated;
-- Row locks on observations require UPDATE privilege on at least one column.
grant update(id) on observations to authenticated;

create function public.study7_diary(op text, data jsonb default '{}')
returns jsonb language plpgsql security invoker
set search_path = pg_catalog, study7
set timezone = 'UTC'
as $body$
declare
 target uuid := (data->>'id')::uuid;
 pid uuid := (data->>'plan_id')::uuid;
 request_id uuid := (data->>'request_id')::uuid;
 made uuid;
 old_plan plans%rowtype;
 obs observations%rowtype;
 n int;
 ts timestamptz := clock_timestamp();
 today_kst date := (ts at time zone 'Asia/Seoul')::date;
 ids uuid[];
 switched timestamptz;
begin
 if auth.uid() is null or not study7.active_session() then raise sqlstate 'PT401' using message='Session ended'; end if;
 if data is null or jsonb_typeof(data)<>'object' or length(data::text)>(case when op='import' then 1000000 else 10000 end) then raise exception 'Invalid payload'; end if;
 if op not in ('read','export','getTask') and data ? 'owner_id' then raise sqlstate 'PT403' using message='Owner is server managed'; end if;
 if (op='next' or (op='task' and target is null) or op='observe') and not exists(select from plans where id=pid) then
   raise sqlstate 'PT404' using message='Not found';
 end if;
 case op
 when 'read','export' then null;
 when 'getTask' then
   if not exists(select from tasks where id=target and deleted is null) then raise sqlstate 'PT404' using message='Not found'; end if;
   return (select to_jsonb(t) from tasks t where id=target and deleted is null);
 when 'startTimer' then
   if not exists(select from tasks where id=target and deleted is null) then raise sqlstate 'PT404' using message='Not found'; end if;
   insert into timers(task_id) values(target);
 when 'cancelTimer' then delete from timers where owner_id=auth.uid();
 when 'import' then
   if exists(select from imports) or exists(select from observations) or coalesce(jsonb_array_length(data->'plans'),0)=0 then
     raise sqlstate 'PT409' using message='Import unavailable';
   end if;
   insert into imports default values;
   insert into plans(id,title,starts,ends,priority,goal,minutes,created) select id,title,starts,ends,priority,goal,minutes,created from jsonb_populate_recordset(null::study7.plans,data->'plans');
   insert into tasks(id,plan_id,title,due,priority,tag,minutes,done,deleted,created) select id,plan_id,title,due,priority,tag,minutes,done,deleted,created from jsonb_populate_recordset(null::study7.tasks,data->'tasks');
   insert into plan_versions(id,plan_id,original,created) select id,plan_id,original,created from jsonb_populate_recordset(null::study7.plan_versions,data->'versions');
   insert into completion_events(id,task_id,created,undone) select id,task_id,created,undone from jsonb_populate_recordset(null::study7.completion_events,data->'events');
   insert into execution_logs(id,task_id,started,ended,reason,note) select id,task_id,started,ended,reason,note from jsonb_populate_recordset(null::study7.execution_logs,data->'logs');
   insert into reviews(id,plan_id,next_id,improvement,from_day,to_day,created) select id,plan_id,next_id,improvement,from_day,to_day,created from jsonb_populate_recordset(null::study7.reviews,data->'reviews');
   if exists(select from plans where title like '[모의]%' or id='60000000-0000-4000-8000-000000000085')
     or exists(select from completion_events where created>ts or undone>ts) or exists(select from execution_logs where ended>ts) then raise exception 'Invalid import'; end if;
 when 'observe' then
   perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text,7));
   if exists(select from observations o where (select count(*) from observation_days d where d.run_id=o.id)<5) then raise sqlstate 'PT409' using message='Already observing'; end if;
   insert into observations(plan_id,question,before_rule) values(pid,trim(data->>'question'),trim(data->>'before_rule'));
 when 'closeDay','changeRule' then
   select * into strict obs from observations where id=target for update;
   ts:=clock_timestamp();
   today_kst:=(ts at time zone 'Asia/Seoul')::date;
   select count(*) into n from observation_days where run_id=target;
   select changed into switched from rule_changes where run_id=target;
   if op='changeRule' then
     if n<>2 or switched is not null or trim(data->>'after_rule')=obs.before_rule
       then raise sqlstate 'PT409' using message='Change before day three'; end if;
     insert into rule_changes(run_id,d1,d2,after_rule,reason) values(target,
       (select id from observation_days where run_id=target and seq=1),
       (select id from observation_days where run_id=target and seq=2),trim(data->>'after_rule'),trim(data->>'reason'));
   else
     if n>=5 or (n>=2 and switched is null) or exists(select from observation_days where run_id=target and local_day>=today_kst)
       then raise sqlstate 'PT409' using message='Check observation order'; end if;
     select coalesce(array_agg(distinct t.id order by t.id),'{}'::uuid[]) into ids
     from tasks t join completion_events e on t.id=e.task_id
     where t.plan_id=obs.plan_id and t.deleted is null and e.undone is null
       and e.created>=greatest(obs.started,switched) and e.created<=ts
       and (e.created at time zone 'Asia/Seoul')::date=today_kst
       and not exists(select from observation_days d where d.run_id=target and t.id=any(d.task_ids));
     if (data->>'expected')::int is distinct from cardinality(ids) or data->>'day' is distinct from today_kst::text then raise sqlstate 'PT409' using message='Refresh totals'; end if;
     insert into observation_days(run_id,seq,local_day,task_ids,memo,closed) values(target,n+1,today_kst,ids,trim(data->>'memo'),ts);
   end if;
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
     if not found then raise sqlstate 'PT404' using message='Not found'; end if;
   end if;
 when 'delete' then
   update tasks set deleted=now() where id=target and deleted is null;
   if not found then raise sqlstate 'PT404' using message='Not found'; end if;
   delete from timers where task_id=target;
 when 'complete','undo' then
   perform 1 from tasks where id=target and deleted is null for update;
   if not found then raise sqlstate 'PT404' using message='Not found'; end if;
   if op='complete' then
     if exists(select from observations o join tasks t on t.plan_id=o.plan_id
       where t.id=target and (select count(*) from observation_days d where d.run_id=o.id)=2
       and not exists(select from rule_changes c where c.run_id=o.id)) then
       raise sqlstate 'PT409' using message='Change rule before completing another task';
     end if;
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
       trim(coalesce(data->>'reason','')),trim(coalesce(data->>'note',''))) on conflict(owner_id,id) do nothing;

   if (data->>'finish')::boolean then delete from timers where task_id=target; end if;
 else raise exception 'Unknown request';
 end case;
 return jsonb_build_object('made',made,
   'plans', coalesce((select jsonb_agg(p order by created desc,id) from plans p),'[]'),
   'tasks', coalesce((select jsonb_agg(t order by due,created,id) from tasks t),'[]'),
   'versions',coalesce((select jsonb_agg(v order by created desc,id) from plan_versions v),'[]'),
   'logs',coalesce((select jsonb_agg(l order by started desc,id) from execution_logs l),'[]'),
   'events',coalesce((select jsonb_agg(e order by created desc,id) from completion_events e),'[]'),
   'reviews',coalesce((select jsonb_agg(r order by created desc,id) from reviews r),'[]'),
   'observations',coalesce((select jsonb_agg(o order by started desc) from observations o),'[]'),
   'days',coalesce((select jsonb_agg(d order by closed) from observation_days d),'[]'),
   'changes',coalesce((select jsonb_agg(c order by changed) from rule_changes c),'[]'),
   'imports',coalesce((select jsonb_agg(i) from imports i),'[]'),
   'timer',(select to_jsonb(ti) from timers ti),
   'server_day',today_kst);

exception when no_data_found or foreign_key_violation then
 raise sqlstate 'PT404' using message='Not found';
end
$body$;
revoke all on function public.study7_diary(text,jsonb) from public,anon;
grant execute on function public.study7_diary(text,jsonb) to authenticated;

-- Limit registrations independently of the Auth password endpoint.
create table study7.signup_budget (bucket text primary key, hits int not null, started timestamptz not null);
alter table study7.signup_budget enable row level security;
grant usage on schema study7 to service_role;
grant select,insert,update,delete on study7.signup_budget to service_role;
create function public.study7_register_budget(k text) returns boolean language plpgsql security invoker set search_path='' as $$
declare n int;
begin
 delete from study7.signup_budget where started<now()-interval '1 hour';
 insert into study7.signup_budget values(k,1,now())
 on conflict(bucket) do update set hits=study7.signup_budget.hits+1 returning hits into n;
 return n<=15;
end $$;
revoke all on function public.study7_register_budget(text) from public,anon,authenticated;
grant execute on function public.study7_register_budget(text) to service_role;
