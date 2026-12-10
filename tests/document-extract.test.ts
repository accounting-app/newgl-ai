import { describe, expect, test } from "bun:test";

import { validateExtraction } from "../src/application/services/document-extraction-service";
import { createFakeAnthropicClient } from "../src/testing/fake-anthropic-client";

describe("validateExtraction", () => {
  test("keeps well-formed fields and rounds amounts", async () => {
    const { fields } = await createFakeAnthropicClient().extractDocument({ apiKey: "k", model: "m", mediaType: "application/pdf", dataBase64: "AAAA" });
    expect(validateExtraction(fields)).toEqual({
      vendor: "Acme Supplies",
      documentNumber: "INV-1001",
      date: "2026-12-01",
      dueDate: "2026-12-31",
      total: 125.5,
      memo: "Office supplies",
      lines: [
        { description: "Paper", amount: 100 },
        { description: "Toner", amount: 25.5 }
      ]
    });
  });

  test("never trusts the model: bad dates, strings and amounts become null", () => {
    const result = validateExtraction({ vendor: 42, date: "12/01/2026", dueDate: "2026-02-31", total: "$1,234.567", memo: "   ", lines: [{ description: "x", amount: "abc" }, { description: "ok", amount: "10" }, "junk"] });
    expect(result).toEqual({ vendor: null, documentNumber: null, date: null, dueDate: null, total: 1234.57, memo: null, lines: [{ description: "ok", amount: 10 }] });
  });

  test("total falls back to the sum of the lines", () => {
    expect(validateExtraction({ lines: [{ description: "a", amount: 1.1 }, { description: "b", amount: 2.2 }] }).total).toBe(3.3);
  });
});
