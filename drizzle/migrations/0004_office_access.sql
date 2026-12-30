-- A lista de convites circula apenas pelo servidor, sem expor o token à equipe.
revoke all on public.organization_invitations from public, anon, authenticated;
revoke insert, update, delete on public.organization_member_permissions from public, anon, authenticated;
revoke insert, update, delete on public.organization_memberships from public, anon, authenticated;
create unique index one_pending_office_invitation
  on public.organization_invitations(organization_id,lower(email)) where status='pending';
alter table public.organization_invitations add column membership_applied_at timestamptz;
--> statement-breakpoint
create function public.complete_office_invitation() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  member_status public.membership_status;
  issuer_role public.org_role;
begin
  if new.status <> 'accepted' then return new; end if;
  if old.status <> 'pending' or old.expires_at <= now() or old.token <> new.token
     or not exists (select 1 from auth.users u where u.id=new.accepted_by_user_id
       and u.email_confirmed_at is not null and lower(u.email)=lower(old.email)) then
    raise exception 'Convite indisponível';
  end if;
  select role into issuer_role from public.organization_memberships
    where organization_id=old.organization_id and user_id=old.invited_by_user_id
    and status='active' for share;
  if issuer_role is null or issuer_role not in ('admin','owner')
    or (issuer_role='admin' and old.role in ('admin','owner'))
    or not public.has_org_permission(old.organization_id,old.invited_by_user_id,'members.invite') then
    raise exception 'Responsável sem permissão para este convite';
  end if;
  select status into member_status from public.organization_memberships
    where organization_id=old.organization_id and user_id=new.accepted_by_user_id for update;
  if member_status='revoked' then
    delete from public.organization_member_permissions where organization_id=old.organization_id and user_id=new.accepted_by_user_id;
    delete from public.case_access where organization_id=old.organization_id and user_id=new.accepted_by_user_id;
    update public.organization_memberships set status='active',role=old.role,invited_by_user_id=old.invited_by_user_id
      where organization_id=old.organization_id and user_id=new.accepted_by_user_id;
  elsif member_status is null then
    insert into public.organization_memberships(organization_id,user_id,role,invited_by_user_id)
    values(old.organization_id,new.accepted_by_user_id,old.role,old.invited_by_user_id);
  end if;
  new.membership_applied_at := now();
  return new;
end $$;
revoke execute on function public.complete_office_invitation() from public,anon,authenticated;
create trigger apply_office_invite before update of status on public.organization_invitations
for each row execute function public.complete_office_invitation();
--> statement-breakpoint
create function public.close_office_invitations() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.organization_invitations set status='revoked'
    where organization_id=old.organization_id and status='pending'
      and (invited_by_user_id=old.user_id or lower(email)=(select lower(email) from auth.users where id=old.user_id));
  return new;
end $$;
revoke execute on function public.close_office_invitations() from public,anon,authenticated;
create trigger close_office_invites after update of status on public.organization_memberships
for each row when (old.status='active' and new.status='revoked')
execute function public.close_office_invitations();
