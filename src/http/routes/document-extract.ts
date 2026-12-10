import type { Hono } from "hono";

import type { ServiceContainer } from "@/application/service-container";
import { documentExtractInputSchema } from "@/domain/models";
import { ValidationError } from "@/shared/errors";

export function documentExtractRoutes(app: Hono, services: ServiceContainer): void {
  app.post("/internal/ai/document-extract", async (context) => {
    const body = await context.req.json().catch(() => null);
    const parsed = documentExtractInputSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError(parsed.error.issues.map((issue) => issue.message).join("; "));
    }

    const { tenantId, mediaType, dataBase64, monthlyAiActions, monthlyTokenCap } = parsed.data;
    const limits =
      monthlyAiActions !== undefined && monthlyTokenCap !== undefined ? { monthlyAiActions, monthlyTokenCap } : undefined;

    const result = await services.documentExtractionService.extract({ tenantId, mediaType, dataBase64, limits });
    return context.json(result, 200);
  });
}
