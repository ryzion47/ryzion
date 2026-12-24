import { describe, expect, it } from "vitest";
import { z } from "zod";
import { friendlyValidationError, validationIssues } from "@/lib/friendly-validation";

function zodErr(schema: z.ZodTypeAny, input: unknown): unknown {
  try {
    schema.parse(input);
  } catch (e) {
    return e;
  }
  throw new Error("expected a validation failure");
}

describe("friendlyValidationError", () => {
  it("turns an empty email into a sentence", () => {
    const err = zodErr(z.object({ email: z.string().email() }), { email: "" });
    expect(friendlyValidationError(err)?.message).toBe("Enter a valid email address.");
  });

  it("names the field for a negative number", () => {
    const err = zodErr(z.object({ budget_amount: z.number().min(0) }), { budget_amount: -5 });
    expect(friendlyValidationError(err)?.message).toBe("Budget amount can't be negative.");
  });

  it("reads the JSON message form (standard-schema path)", () => {
    const issues = [
      { code: "too_small", origin: "string", minimum: 1, path: ["name"], message: "x" },
    ];
    const err = new Error(JSON.stringify(issues, undefined, 2));
    expect(friendlyValidationError(err)?.message).toBe("Name is required.");
  });

  it("leaves ordinary errors alone", () => {
    expect(validationIssues(new Error("Invalid login credentials"))).toBeNull();
    expect(friendlyValidationError(new Error("[not json"))).toBeNull();
  });
});
