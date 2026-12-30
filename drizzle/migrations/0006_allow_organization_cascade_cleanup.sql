CREATE OR REPLACE FUNCTION public.prevent_last_owner_removal()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $function$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.role = 'owner' AND OLD.status = 'active'
       AND pg_trigger_depth() = 1
       AND public.org_active_owner_count(OLD.organization_id) <= 1 THEN
      RAISE EXCEPTION 'Não é possível remover o último owner da organização';
    END IF;
    RETURN OLD;
  END IF;
  IF OLD.role = 'owner' AND OLD.status = 'active'
     AND (NEW.role <> 'owner' OR NEW.status <> 'active')
     AND public.org_active_owner_count(OLD.organization_id) <= 1 THEN
    RAISE EXCEPTION 'Não é possível remover o último owner da organização';
  END IF;
  RETURN NEW;
END;
$function$;