-- Cada advogado tem seu rascunho em cada escritório. Propostas do Comercial
-- continuam usando o índice próprio em proposal_id. Nenhuma linha é excluída.
DO $$
BEGIN
 CREATE UNIQUE INDEX IF NOT EXISTS proposal_drafts_author_office_case_uniq
 ON public.proposal_drafts (organization_id, created_by_user_id, COALESCE(case_id,'00000000-0000-0000-0000-000000000000'::uuid)) WHERE proposal_id IS NULL;
 DROP INDEX IF EXISTS public.proposal_drafts_user_case_uidx;
 DROP INDEX IF EXISTS public.proposal_drafts_legacy_scope_uniq;
 IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='proposal_drafts' AND policyname='proposal_drafts_personal') THEN
   CREATE POLICY proposal_drafts_personal ON public.proposal_drafts AS RESTRICTIVE FOR ALL TO authenticated
    USING (proposal_id IS NOT NULL OR created_by_user_id=auth.uid())
    WITH CHECK (proposal_id IS NOT NULL OR created_by_user_id=auth.uid());
 END IF;
END $$;
