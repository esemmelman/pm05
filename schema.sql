create table public.pm05_entries (
 workspace uuid not null, id uuid not null, title text not null, notes text not null default '', bucket int not null check(bucket in (0,1)), due date, done boolean default false, created timestamptz default now(), primary key(workspace,id));
alter table public.pm05_entries enable row level security;
revoke all on public.pm05_entries from public, anon, authenticated;
grant select,insert,update,delete on public.pm05_entries to anon;
create policy private_workspace on public.pm05_entries for all to anon using (workspace = (select nullif(current_setting('request.headers',true)::json->>'x-pm05','')::uuid)) with check (workspace = (select nullif(current_setting('request.headers',true)::json->>'x-pm05','')::uuid));
alter table public.pm05_entries add column sort_position double precision;
