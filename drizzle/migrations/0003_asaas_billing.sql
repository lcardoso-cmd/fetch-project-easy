-- Aplicar primeiro em homologação. Mantém uma assinatura por organização.
alter table public.organization_subscriptions drop constraint if exists org_subs_provider_check,
  add constraint org_subs_provider_check check (provider in ('stripe','manual','asaas'));
alter table public.organization_invoices drop constraint if exists org_invoices_origin_check,
  add constraint org_invoices_origin_check check (origin in ('stripe','manual','asaas'));
alter table public.organization_payments drop constraint if exists org_payments_provider_check,
  add constraint org_payments_provider_check check (provider in ('stripe','manual','asaas'));
-- ON CONFLICT (coluna) do PostgREST precisa de índices sem predicado.
create unique index if not exists billing_invoice_ext on public.organization_invoices(external_invoice_id);
create unique index if not exists billing_payment_ext on public.organization_payments(external_payment_id);
create unique index if not exists billing_sub_ext on public.organization_subscriptions(external_subscription_id);
-- Impede referência cruzada inclusive em gravações com service_role.
create unique index if not exists billing_invoice_org on public.organization_invoices(id,organization_id);
alter table public.organization_payments add constraint billing_same_org
  foreign key(invoice_id,organization_id) references public.organization_invoices(id,organization_id)
  not valid;

create table public.asaas_orders (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  environment text not null check(environment in ('sandbox','live')),
  plan_id uuid not null references public.plans(id),
  cycle text not null check(cycle in ('month','year')),
  amount_cents int not null check(amount_cents>0),
  customer_id text, subscription_id text,
  created_at timestamptz not null default now(), closed_at timestamptz,
  unique(environment,subscription_id)
);
create unique index asaas_open_order on public.asaas_orders(organization_id,environment) where closed_at is null;
alter table public.asaas_orders enable row level security;
revoke all on public.asaas_orders from public,anon,authenticated;
grant select,insert,update on public.asaas_orders to service_role;

create or replace function public.apply_asaas_payment(
  _order uuid,_event text,_type text,_payment text,_status text,_due date,
  _method text,_paid date,_url text
) returns text language plpgsql security invoker set search_path=public,pg_temp as $$
declare
  o public.asaas_orders; sub public.organization_subscriptions;
  inv uuid; ext text; target public.invoice_status; state public.subscription_status;
  paid_at_value timestamptz; cycle_end timestamptz; org_state text;
begin
  select * into strict o from public.asaas_orders where id=_order for update;
  if o.subscription_id is null or o.customer_id is null then raise exception 'unlinked order'; end if;
  ext:='asaas:'||o.environment||':'||_payment;
  insert into public.billing_webhook_events(provider,environment,external_event_id,type,organization_id,
      summary,status,attempts,processed_at)
    values ('asaas',o.environment,o.environment||':'||_event,_type,o.organization_id,
      jsonb_build_object('payment',_payment,'status',_status,'order_id',o.id),'processed',1,now())
    on conflict(provider,external_event_id) do nothing;
  if not found then return 'duplicate'; end if;
  if o.environment='sandbox' then return 'sandbox'; end if;

  select status::text into strict org_state from public.organizations where id=o.organization_id for update;
  select * into sub from public.organization_subscriptions where organization_id=o.organization_id for update;
  target:=case when _status in ('CONFIRMED','RECEIVED') then 'paid'
    when _status='OVERDUE' then 'overdue'
    when _status in ('DELETED','REFUNDED','CHARGEBACK_REQUESTED','CHARGEBACK_DISPUTE') then 'void'
    when _status='PENDING' then 'open' end;
  if target is null then
    update public.billing_webhook_events set status='ignored' where provider='asaas' and external_event_id=o.environment||':'||_event;
    return 'review';
  end if;
  if target='paid' then paid_at_value:=coalesce(_paid::timestamp at time zone 'America/Sao_Paulo',now()); end if;
  cycle_end:=(_due + case when o.cycle='year' then interval '1 year' else interval '1 month' end)
    at time zone 'America/Sao_Paulo';
  insert into public.organization_invoices as i(organization_id,external_invoice_id,number,origin,environment,
     status,total_cents,subtotal_cents,issued_at,due_date,paid_at,hosted_url,period_start,period_end)
    values(o.organization_id,ext,ext,'asaas',o.environment,target,o.amount_cents,o.amount_cents,now(),_due,
      paid_at_value,_url,_due,(cycle_end at time zone 'America/Sao_Paulo')::date)
    on conflict(external_invoice_id) do update set status=excluded.status, paid_at=coalesce(i.paid_at,excluded.paid_at),
      hosted_url=excluded.hosted_url,updated_at=now()
      where i.organization_id=o.organization_id and i.due_date=_due and i.origin='asaas'
      and not (i.status='void' and excluded.status<>'void')
      and not (i.status='paid' and excluded.status in ('open','overdue'))
    returning id into inv;
  if inv is null then return 'stale'; end if;
  if target='paid' then
    insert into public.organization_payments(organization_id,invoice_id,external_payment_id,provider,environment,
      amount_cents,method,paid_at,status)
      values(o.organization_id,inv,ext,'asaas','live',o.amount_cents,_method,paid_at_value,'succeeded')
      on conflict(external_payment_id) do nothing;
  elsif target='void' then
    update public.organization_payments set status=case when _status='REFUNDED' then 'refunded' else 'failed' end
      where external_payment_id=ext and organization_id=o.organization_id;
  end if;
  -- Não alterar outro contrato, nem liberar acesso por boleto emitido, ciclo antigo ou bloqueio administrativo.
  if o.closed_at is not null or org_state in ('suspended','cancelled') or target='open' then return 'recorded'; end if;
  if sub.id is not null and sub.external_subscription_id is distinct from o.subscription_id then
    if sub.status not in ('trialing','cancelled') or (sub.status='trialing' and sub.external_subscription_id is not null)
      then return 'other_contract'; end if;
  end if;
  if sub.external_subscription_id=o.subscription_id then
    if sub.current_period_start > (_due::timestamp at time zone 'America/Sao_Paulo') then return 'past_cycle'; end if;
    if target='void' and sub.current_period_start <> (_due::timestamp at time zone 'America/Sao_Paulo') then return 'recorded'; end if;
    if target='overdue' and sub.current_period_end>now() then return 'recorded'; end if;
  elsif target<>'paid' then return 'recorded';
  end if;
  state:=case when target='paid' then 'active' when target='overdue' then 'past_due' else 'suspended' end;
  insert into public.organization_subscriptions(organization_id,plan_id,status,provider,environment,
    external_subscription_id,external_customer_id,billing_interval,amount_cents,currency,current_period_start,current_period_end)
  values(o.organization_id,o.plan_id,state,'asaas','live',o.subscription_id,o.customer_id,o.cycle,
    o.amount_cents,'BRL',_due::timestamp at time zone 'America/Sao_Paulo',cycle_end)
  on conflict(organization_id) do update set plan_id=excluded.plan_id,status=excluded.status,
    provider='asaas',environment='live',external_subscription_id=excluded.external_subscription_id,
    external_customer_id=excluded.external_customer_id,billing_interval=excluded.billing_interval,
    amount_cents=excluded.amount_cents,currency='BRL',current_period_start=excluded.current_period_start,
    current_period_end=excluded.current_period_end,cancelled_at=null,trial_end=null,external_price_id=null,
    cancel_at_period_end=case when organization_subscriptions.external_subscription_id=o.subscription_id then organization_subscriptions.cancel_at_period_end else false end,cancel_effective_at=null,past_due_since=case when state='past_due' then now() end,
    updated_at=now() returning id into sub.id;
  update public.organization_invoices set subscription_id=sub.id where id=inv;
  if state='active' then
    update public.organizations set status='active',billing_environment='live',converted_at=coalesce(converted_at,now()),
      grace_until=null where id=o.organization_id;
  end if;
  insert into public.subscription_events(organization_id,subscription_id,event,to_status,to_plan_id,metadata)
    values(o.organization_id,sub.id,'asaas.'||lower(_type),state,o.plan_id,jsonb_build_object('payment',_payment));
  return state::text;
end $$;
revoke all on function public.apply_asaas_payment(uuid,text,text,text,text,date,text,date,text) from public,anon,authenticated;
grant execute on function public.apply_asaas_payment(uuid,text,text,text,text,date,text,date,text) to service_role;

-- Uma assinatura expirada não libera IA mesmo na ausência de webhook de atraso.
create or replace function public.org_is_active(_organization_id uuid)
returns boolean language sql stable security definer set search_path=public as $$
  select exists (
    select 1 from public.organizations o
    left join public.organization_subscriptions s on s.organization_id=o.id
    where o.id=_organization_id and (
      (o.status='trial' and public.org_trial_end(o.id)>now()) or
      (o.status='active' and (
        s.provider is distinct from 'asaas' or
        (s.environment='live' and s.status='active' and s.current_period_end>now())
      ))
    )
  );
$$;

-- Dados comerciais e de permissão só podem ser alterados pelo servidor.
revoke update,insert on public.organizations from authenticated;
grant insert(name,legal_name,tax_id,created_by_user_id) on public.organizations to authenticated;
grant update(name,legal_name,tax_id,billing_email,phone,primary_contact_name,domain,
  address_line,address_city,address_state,address_postal_code,country) on public.organizations to authenticated;

-- A área comercial exige operações privilegiadas no servidor.
revoke all privileges on public.organizations,public.organization_invoices,public.organization_payments,
  public.organization_subscriptions,public.billing_webhook_events,public.subscription_events from anon;
revoke insert,update,delete,truncate,references,trigger on public.organization_invoices,
  public.organization_payments,public.organization_subscriptions,public.billing_webhook_events,
  public.subscription_events from authenticated;
revoke delete,truncate,references,trigger on public.organizations from authenticated;

-- Baixa integral manual. Reserva e liquida a mesma fatura na transação de inserção.
create function public.match_manual_invoice() returns trigger
language plpgsql security invoker set search_path=public,pg_temp as $$
begin
  if new.provider='manual' and new.invoice_id is not null and new.status='succeeded' then
    update public.organization_invoices set status='paid',paid_at=new.paid_at,updated_at=now()
      where id=new.invoice_id and organization_id=new.organization_id and origin='manual'
        and status in ('open','overdue') and total_cents=new.amount_cents;
    if not found then raise exception 'Fatura indisponível para baixa integral.'; end if;
  end if;
  return new;
end $$;
revoke all on function public.match_manual_invoice() from public,anon,authenticated;
create trigger match_manual_invoice before insert on public.organization_payments
  for each row execute function public.match_manual_invoice();
