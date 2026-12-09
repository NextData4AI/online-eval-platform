create table public.operator_views(user_id uuid primary key, selected_role public.app_role not null default 'user');
grant select,insert,update on public.operator_views to authenticated; grant all on public.operator_views to service_role;
alter table public.operator_views enable row level security;
create policy own_view_read on public.operator_views for select to authenticated using(user_id=auth.uid());
create policy own_view_insert on public.operator_views for insert to authenticated with check(user_id=auth.uid() and (selected_role='user' or public.has_role(auth.uid(),'admin')));
create policy own_view_update on public.operator_views for update to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid() and (selected_role='user' or public.has_role(auth.uid(),'admin')));