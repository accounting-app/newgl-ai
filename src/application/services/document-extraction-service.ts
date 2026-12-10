import type { AnthropicClient, CredentialsService, DocumentExtractionService, UsageService } from "@/application/contracts";
import { AppError } from "@/shared/errors";
import type { DocumentExtraction, DocumentExtractionRaw, DocumentMediaType, PlanLimits } from "@/domain/models";

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

const text = (value: unknown, max: number): string | null => {
  if (typeof value !== "string") return null;
  const trimmed = value.replace(/\s+/g, " ").trim();
  return trimmed ? trimmed.slice(0, max) : null;
};

const isoDate = (value: unknown): string | null => {
  if (typeof value !== "string" || !ISO_DATE.test(value)) return null;
  const parsed = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value ? null : value;
};

const money = (value: unknown): number | null => {
  const number = typeof value === "string" ? Number(value.replace(/[$,\s]/g, "")) : value;
  return typeof number === "number" && Number.isFinite(number) && Math.abs(number) < 1e9 ? Math.round(number * 100) / 100 : null;
};

/**
 * Nothing the model says is trusted: text is trimmed and capped, dates must be real
 * yyyy-MM-dd days, amounts must be finite numbers, and anything else becomes null.
 */
export function validateExtraction(raw: DocumentExtractionRaw): DocumentExtraction {
  const lines: DocumentExtraction["lines"] = [];
  if (Array.isArray(raw.lines)) {
    for (const entry of raw.lines.slice(0, 50)) {
      const line = entry as { description?: unknown; amount?: unknown };
      const amount = money(line?.amount);
      if (amount !== null) lines.push({ description: text(line?.description, 200) ?? "", amount });
    }
  }
  const total = money(raw.total) ?? (lines.length > 0 ? Math.round(lines.reduce((sum, l) => sum + l.amount, 0) * 100) / 100 : null);
  return {
    vendor: text(raw.vendor, 120),
    documentNumber: text(raw.documentNumber, 60),
    date: isoDate(raw.date),
    dueDate: isoDate(raw.dueDate),
    total,
    memo: text(raw.memo, 300),
    lines
  };
}

export class DocumentExtractionServiceImpl implements DocumentExtractionService {
  constructor(
    private readonly credentialsService: CredentialsService,
    private readonly usageService: UsageService,
    private readonly anthropicClient: AnthropicClient
  ) {}

  async extract(params: { tenantId: string; mediaType: DocumentMediaType; dataBase64: string; limits?: PlanLimits }) {
    const resolved = await this.credentialsService.resolveKey(params.tenantId);

    if (resolved.enforceQuota) {
      if (!params.limits) {
        throw new Error("Plan limits are required to check quota for a platform-key tenant (missing monthlyAiActions/monthlyTokenCap)");
      }
      await this.usageService.assertWithinQuota(params.tenantId, params.limits);
    }

    let result: Awaited<ReturnType<AnthropicClient["extractDocument"]>>;
    try {
      result = await this.anthropicClient.extractDocument({
        apiKey: resolved.apiKey,
        model: resolved.model,
        mediaType: params.mediaType,
        dataBase64: params.dataBase64
      });
    } catch (error) {
      // The provider refused or the answer was not usable: say so plainly instead of a bare 500.
      console.error("[document-extract]", error instanceof Error ? error.message : error);
      throw new AppError("The AI service could not read this file. Check the AI key in settings or try another file.", 502);
    }

    await this.usageService.recordUsage({
      tenantId: params.tenantId,
      feature: "document-extract",
      model: resolved.model,
      keySource: resolved.source,
      actions: 1,
      inputTokens: result.usage.inputTokens,
      outputTokens: result.usage.outputTokens,
      cacheReadTokens: 0,
      cacheCreationTokens: 0,
      costUsd: 0
    });

    return {
      extraction: validateExtraction(result.fields),
      usage: { actions: 1, inputTokens: result.usage.inputTokens, outputTokens: result.usage.outputTokens },
      keySource: resolved.source
    };
  }
}
