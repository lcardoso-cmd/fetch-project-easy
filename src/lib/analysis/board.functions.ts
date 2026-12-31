import { createServerFn } from "@tanstack/react-start";
import { requireOrgPermission } from "@/lib/org-middleware";
import { z } from "zod";
import { action } from "./core";
const scope = z.object({ caseId: z.string().uuid() });
const auth = requireOrgPermission("ai.use");
export const getBoard = createServerFn({ method: "POST" })
  .middleware([auth])
  .validator(scope.extend({ rev: z.number().int().positive().optional() }))
  .handler(async ({ data, context }) =>
    (await import("./service.server")).loadBoard(context, data.caseId, data.rev),
  );
export const verifyFinalBoardExport = createServerFn({ method: "POST" })
  .middleware([auth])
  .validator(scope.extend({ revision: z.number().int().positive() }))
  .handler(async ({ data, context }) =>
    (await import("./service.server")).verifyFinalBoard(context, data.caseId, data.revision),
  );
export const changeBoard = createServerFn({ method: "POST" })
  .middleware([auth])
  .validator(scope.extend({ revision: z.number().int().min(0), action }))
  .handler(async ({ data, context }) =>
    (await import("./service.server")).writeBoard(context, data.caseId, data.revision, data.action),
  );
export const searchBoard = createServerFn({ method: "POST" })
  .middleware([auth])
  .validator(
    scope.extend({
      document: z.union([z.string().uuid(), z.literal("")]),
      term: z.string().trim().max(200),
      page: z.number().int().positive().optional(),
      start: z.number().int().nonnegative(),
    }),
  )
  .handler(async ({ data, context }) =>
    (await import("./service.server")).findSources(
      context,
      data.caseId,
      data.document,
      data.term,
      data.page,
      data.start,
    ),
  );
export const inspectFile = createServerFn({ method: "POST" })
  .middleware([auth])
  .validator(scope.extend({ document: z.string().uuid(), start: z.number().int().min(0) }))
  .handler(async ({ data, context }) =>
    (await import("./service.server")).inspect(context, data.caseId, data.document, data.start),
  );
export const shareBoard = createServerFn({ method: "POST" })
  .middleware([auth])
  .validator(
    scope.extend({
      operation: z.discriminatedUnion("kind", [
        z.object({
          kind: z.literal("issue"),
          label: z.string().trim().min(2).max(100),
          message: z.string().trim().min(10).max(4000),
          days: z.number().int().min(1).max(30),
          approved: z.literal(true),
        }),
        z.object({ kind: z.literal("revoke"), id: z.string().regex(/^[a-f0-9]{64}$/) }),
        z.object({ kind: z.literal("list") }),
      ]),
    }),
  )
  .handler(async ({ data, context }) => {
    const { root } = await (await import("./service.server")).access(context, data.caseId, true);
    const api = await import("./vault.server"),
      op = data.operation;
    if (op.kind === "issue") {
      const link = await api.issue(
        context.organizationId,
        data.caseId,
        context.userId,
        op.label,
        op.message,
        op.days,
      );
      return { ...link, links: [] };
    }
    if (op.kind === "revoke") await api.revoke(root, op.id);
    return { token: "", until: 0, links: await api.shares(root) };
  });
export const readUpdate = createServerFn({ method: "POST" })
  .validator(z.object({ token: z.string().regex(/^[0-9a-f-]{72}$/) }))
  .handler(async ({ data }) => {
    const { setResponseHeader } = await import("@tanstack/react-start/server");
    setResponseHeader("Cache-Control", "private, no-store");
    return (await import("./vault.server")).openPortal(data.token);
  });
