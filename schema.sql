create table public.pm05_entries (
 workspace uuid not null, id uuid not null, title text not null, notes text not null default '', bucket int not null check(bucket in (0,1)), due date, done boolean default false, created timestamptz default now(), primary key(workspace,id));
alter table public.pm05_entries enable row level security;
revoke all on public.pm05_entries from public, anon, authenticated;
grant select,insert,update,delete on public.pm05_entries to anon;
create policy private_workspace on public.pm05_entries for all to anon using (workspace = (select nullif(current_setting('request.headers',true)::json->>'x-pm05','')::uuid)) with check (workspace = (select nullif(current_setting('request.headers',true)::json->>'x-pm05','')::uuid));
alter table public.pm05_entries add column sort_position double precision;
alter table public.pm05_entries add column is_project boolean not null default false, add column project_id uuid, add constraint pm05_project_fk foreign key(workspace,project_id) references public.pm05_entries(workspace,id), add constraint pm05_project_location check(project_id is null or (bucket=0 and not is_project));
create index pm05_project_members on public.pm05_entries(workspace,project_id);
notify pgrst,'reload schema';
alter table public.pm05_entries add column is_document boolean not null default false;
notify pgrst,'reload schema';
create table public.pm05_task_notes (
 workspace uuid not null, task_id uuid not null, id uuid not null default gen_random_uuid(),
 body text not null check(length(btrim(body))>0), created timestamptz not null default now(),
 primary key(workspace,id),
 foreign key(workspace,task_id) references public.pm05_entries(workspace,id) on delete cascade
);
create index pm05_notes_by_task on public.pm05_task_notes(workspace,task_id,created desc);
alter table public.pm05_task_notes enable row level security;
revoke all on public.pm05_task_notes from public,anon,authenticated;
grant select,insert on public.pm05_task_notes to anon;
create policy private_task_notes on public.pm05_task_notes for all to anon
 using(workspace=(select nullif(current_setting('request.headers',true)::json->>'x-pm05','')::uuid))
 with check(workspace=(select nullif(current_setting('request.headers',true)::json->>'x-pm05','')::uuid));
notify pgrst,'reload schema';
create or replace function public.pm05_require_project() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 if not new.is_project and not exists (
  select 1 from public.pm05_entries p where p.workspace=new.workspace and p.id=new.project_id and p.is_project
 ) then raise exception 'Select a project before adding a task or document' using errcode='23514';
 end if;
 return new;
end;
$$;
revoke all on function public.pm05_require_project() from public, anon, authenticated;
create trigger pm05_check_project before insert on public.pm05_entries
for each row execute function public.pm05_require_project();
create table public.pm05_dayflow_access(workspace uuid primary key);
alter table public.pm05_dayflow_access enable row level security;
revoke all on public.pm05_dayflow_access from public,anon,authenticated;
grant select on public.pm05_dayflow_access to anon;
create policy pm05_calendar_read on public.pm05_dayflow_access for select to anon
using(workspace=(select nullif(current_setting('request.headers',true)::json->>'x-pm05','')::uuid));
create function public.pm05_calendar_events(project uuid)
returns table(date date,title text,start_time time)
language sql stable security invoker set search_path='' as $$
 select ev.date,ev.title,ev.start_time
 from public.gantt01_dayflow_dated_20261017 ev
 where exists (
  select 1 from public.pm05_entries t
  join public.pm05_dayflow_access a on a.workspace=t.workspace
  where t.project_id=project and not t.is_document and not t.is_project and t.due=ev.date
 )
 order by ev.date,ev.start_time nulls first,ev.title,ev.id
$$;
revoke all on function public.pm05_calendar_events(uuid) from public,anon,authenticated;
grant execute on function public.pm05_calendar_events(uuid) to anon;
notify pgrst,'reload schema';
create function public.pm05_events_on_day(due_day date)
returns table(date date,title text,start_time time)
language sql stable security invoker set search_path='' as $$
 select ev.date,ev.title,ev.start_time
 from public.gantt01_dayflow_dated_20261017 ev
 where ev.date=due_day and exists (
  select 1 from public.pm05_entries t
  join public.pm05_dayflow_access a on a.workspace=t.workspace
  where not t.is_document and not t.is_project and t.due=due_day
 )
 order by ev.start_time nulls first,ev.title,ev.id
$$;
revoke all on function public.pm05_events_on_day(date) from public,anon,authenticated;
grant execute on function public.pm05_events_on_day(date) to anon;
notify pgrst,'reload schema';
