// Autenticação para server routes (paralelo ao requireSupabaseAuth de serverFn).
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

function isNewSupabaseApiKey(value: string): boolean {
  return value.startsWith("sb_publishable_") || value.startsWith("sb_secret_");
}

function createSupabaseFetch(supabaseKey: string): typeof fetch {
  return (input, init) => {
    const headers = new Headers(
      typeof Request !== "undefined" && input instanceof Request ? input.headers : undefined,
    );
    if (init?.headers) {
      new Headers(init.headers).forEach((value, key) => headers.set(key, value));
    }
    if (
      isNewSupabaseApiKey(supabaseKey) &&
      headers.get("Authorization") === `Bearer ${supabaseKey}`
    ) {
      headers.delete("Authorization");
    }
    headers.set("apikey", supabaseKey);
    return fetch(input, { ...init, headers });
  };
}

export async function authenticateRequest(request: Request) {
  const SUPABASE_URL = process.env.SUPABASE_URL;
  const SUPABASE_PUBLISHABLE_KEY = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) {
    throw new Response("Backend não configurado", { status: 500 });
  }

  const authHeader = request.headers.get("authorization");
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    throw new Response("Unauthorized", { status: 401 });
  }
  const token = authHeader.slice("Bearer ".length).trim();
  if (!token || token.split(".").length !== 3) {
    throw new Response("Unauthorized", { status: 401 });
  }

  const supabase = createClient<Database>(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    global: {
      fetch: createSupabaseFetch(SUPABASE_PUBLISHABLE_KEY),
      headers: { Authorization: `Bearer ${token}` },
    },
    auth: {
      storage: undefined,
      persistSession: false,
      autoRefreshToken: false,
    },
  });

  const { data, error } = await supabase.auth.getClaims(token);
  if (error || !data?.claims?.sub) {
    throw new Response("Unauthorized", { status: 401 });
  }

  const userId = data.claims.sub as string;
  const { resolveActiveOrganizationId } = await import("@/lib/org-middleware");
  const organizationId = await resolveActiveOrganizationId(supabase, userId).catch(() => null);
  if (!organizationId) {
    throw new Response("Nenhuma organização ativa para este usuário", { status: 403 });
  }
  return { supabase, userId, organizationId };
}

export async function authenticateAiRequest(request: Request) {
  const auth = await authenticateRequest(request);
  const [permission, eligibility] = await Promise.all([
    auth.supabase.rpc("has_org_permission", {
      _organization_id: auth.organizationId,
      _user_id: auth.userId,
      _permission: "ai.use",
    }),
    auth.supabase.rpc("org_can_use_ai", { _organization_id: auth.organizationId }),
  ]);
  if (permission.error || eligibility.error)
    throw new Response("Não foi possível validar o acesso.", { status: 503 });
  if (permission.data !== true || eligibility.data !== true)
    throw new Response("Acesso à IA indisponível para este usuário ou escritório.", {
      status: 403,
    });
  return auth;
}
