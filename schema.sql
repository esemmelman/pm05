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
