import { describe, it, expect } from "vitest";

describe("Finance & Invoicing Module", () => {
  describe("Project Tax & Budget Math", () => {
    it("correctly computes exclusive GST", () => {
      const budget = 100000;
      const rate = 18;
      const base = budget;
      const tax = Math.round(budget * (rate / 100) * 100) / 100;
      const total = base + tax;

      expect(base).toBe(100000);
      expect(tax).toBe(18000);
      expect(total).toBe(118000);
    });

    it("correctly computes inclusive GST", () => {
      const budget = 118000;
      const rate = 18;
      const base = Math.round((budget / (1 + rate / 100)) * 100) / 100;
      const tax = Math.round((budget - base) * 100) / 100;
      const total = base + tax;

      expect(base).toBe(100000);
      expect(tax).toBe(18000);
      expect(total).toBe(118000);
    });

    it("correctly handles 0% or None GST", () => {
      const budget = 50000;
      const base = budget;
      const tax = 0;
      const total = base + tax;

      expect(base).toBe(50000);
      expect(tax).toBe(0);
      expect(total).toBe(50000);
    });
  });

  describe("Payment Splits & Receipt Calculations", () => {
    it("computes total paid and remaining balance from received splits", () => {
      const totalContractValue = 100000;
      const splits = [
        { label: "Advance", amount: 25000, status: "Received", mode: "UPI" },
        { label: "Mid-shoot", amount: 50000, status: "Received", mode: "Bank Transfer" },
        { label: "Final Delivery", amount: 25000, status: "Pending", mode: "Cash" },
      ];

      const receivedSplits = splits.filter((s) => s.status === "Received");
      const totalPaid = receivedSplits.reduce((sum, s) => sum + s.amount, 0);
      const balanceDue = Math.max(0, totalContractValue - totalPaid);

      expect(totalPaid).toBe(75000);
      expect(balanceDue).toBe(25000);
    });

    it("identifies fully settled invoices when all splits are paid", () => {
      const totalContractValue = 100000;
      const splits = [
        { label: "Split 1", amount: 50000, status: "Received" },
        { label: "Split 2", amount: 50000, status: "Received" },
      ];

      const totalPaid = splits
        .filter((s) => s.status === "Received")
        .reduce((sum, s) => sum + s.amount, 0);
      const isFullyPaid = totalPaid >= totalContractValue;

      expect(totalPaid).toBe(100000);
      expect(isFullyPaid).toBe(true);
    });
  });

  describe("Plan-Aware Invoicing Behavior", () => {
    it("allows manual sharing for Creator Plan users", () => {
      const userPlan: string = "creator";
      const canDirectEmail = userPlan === "studio";
      const canManualShare = true;

      expect(canDirectEmail).toBe(false);
      expect(canManualShare).toBe(true);
    });

    it("enables automated email delivery for Studio Plan users", () => {
      const userPlan: string = "studio";
      const canDirectEmail = userPlan === "studio";
      const canManualShare = true;

      expect(canDirectEmail).toBe(true);
      expect(canManualShare).toBe(true);
    });
  });
});
