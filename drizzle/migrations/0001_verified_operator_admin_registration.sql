create table public.eval_admin_allowlist(email text primary key);
grant all on public.eval_admin_allowlist to service_role; alter table public.eval_admin_allowlist enable row level security;
insert into public.eval_admin_allowlist values('ai4nextpm@gmail.com');
create function public.provision_verified_eval_admin() returns trigger language plpgsql security definer set search_path=public as $$ begin if new.email_confirmed_at is not null and exists(select 1 from public.eval_admin_allowlist where email=lower(new.email)) then insert into public.user_roles(user_id,role) values(new.id,'admin') on conflict do nothing; end if; return new; end $$;
revoke all on function public.provision_verified_eval_admin() from public,anon,authenticated;
create trigger provision_verified_eval_admin after insert or update of email_confirmed_at,email on auth.users for each row execute function public.provision_verified_eval_admin();
insert into public.user_roles(user_id,role) select id,'admin'::public.app_role from auth.users where lower(email)='ai4nextpm@gmail.com' and email_confirmed_at is not null on conflict do nothing;