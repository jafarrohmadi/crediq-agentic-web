// Pure data catalog and live deterministic API client for Crediq Core (https://crediq.id).
// Safe to import in both the main browser page and the headless cross-site action bridge
// (never touches document or window on module load).

export class CrediqData {
  static API_ORIGIN = "https://crediq.id";

  static PRODUCTS = [
    {
      id: "bnpl-installment",
      name: "Crediq BNPL Installment",
      repaymentStructure: "INSTALLMENT_BASED",
      interestType: "DECLINING_BALANCE",
      defaultAnnualRatePercent: 24,
      minPrincipalIDR: 500_000,
      maxPrincipalIDR: 100_000_000,
      supportedTenorsMonths: [3, 6, 12, 24],
      ojkCapEnabled: true,
      summary: "Fixed monthly annuity installments with declining-balance interest and OJK 100% total-cost cap.",
    },
    {
      id: "vaultcard-vcc",
      name: "VaultCard Corporate Virtual Card",
      repaymentStructure: "STATEMENT_BASED",
      interestType: "DECLINING_BALANCE",
      defaultAnnualRatePercent: 21,
      minPrincipalIDR: 1_000_000,
      maxPrincipalIDR: 250_000_000,
      supportedTenorsMonths: [3, 6, 12],
      ojkCapEnabled: true,
      summary: "Revolving corporate spending limit with statement-based billing cycles and instant freeze/unfreeze controls.",
    },
    {
      id: "working-capital-bullet",
      name: "Working Capital Bullet Line",
      repaymentStructure: "BULLET_REPAYMENT",
      interestType: "FLAT",
      defaultAnnualRatePercent: 18,
      minPrincipalIDR: 2_000_000,
      maxPrincipalIDR: 500_000_000,
      supportedTenorsMonths: [3, 6, 12],
      ojkCapEnabled: true,
      summary: "Short-term invoice and inventory financing with flat-rate pricing and single maturity settlement.",
    },
  ];

  static INTEREST_TYPES = ["DECLINING_BALANCE", "FLAT"];

  static COMPLIANCE = {
    regulator: "OJK (Otoritas Jasa Keuangan)",
    totalCostCapRule:
      "Total cumulative interest and fees are strictly capped at 100% of original principal under OJK consumer lending protection guidelines.",
    ledgerArchitecture:
      "Atomic double-entry General Ledger (PostgreSQL + Go) verified continuously at 0.0000 trial-balance drift.",
    publicEndpoints: {
      health: "https://crediq.id/health",
      compareTenors: "https://crediq.id/public/v1/compare-tenors",
      docs: "https://crediq.id/docs",
    },
    notSupported: [
      "Final credit approval or live fund disbursement (requires operator KYC & underwriting in Crediq Operations Console)",
      "Viewing private borrower balances, freezing/unfreezing live production accounts, or recording repayments",
      "Foreign-currency loans (all simulations and quotes are denominated in Indonesian Rupiah, IDR)",
    ],
  };

  static productIds() {
    return CrediqData.PRODUCTS.map((p) => p.id);
  }

  static findProduct(id) {
    return CrediqData.PRODUCTS.find((p) => p.id === id) || null;
  }

  static formatIDR(amount) {
    const n = Math.round(Number(amount) || 0);
    return `Rp ${n.toLocaleString("id-ID")}`;
  }

  /**
   * Resolve API URL: use same-origin relative path when hosted on crediq.id,
   * otherwise call https://crediq.id directly.
   */
  static apiUrl(pathname) {
    try {
      if (typeof location !== "undefined" && location.origin === CrediqData.API_ORIGIN) {
        return pathname;
      }
    } catch {
      // Ignore in non-browser contexts
    }
    return `${CrediqData.API_ORIGIN}${pathname}`;
  }

  /**
   * Check live Crediq Core health via GET /health.
   */
  static async checkCoreHealth(fetchImpl = globalThis.fetch) {
    if (typeof fetchImpl !== "function") {
      return { ok: false, reason: "Fetch API is unavailable in this environment." };
    }
    const url = CrediqData.apiUrl("/health");
    const started = Date.now();
    try {
      const res = await fetchImpl(url, { method: "GET" });
      const latencyMs = Date.now() - started;
      const text = await res.text();
      let body = text;
      try {
        body = JSON.parse(text);
      } catch {
        // Plain text health body is fine
      }
      if (!res.ok) {
        return {
          ok: false,
          status: res.status,
          endpoint: url,
          latencyMs,
          reason: `Crediq Core health check returned HTTP ${res.status}.`,
        };
      }
      return {
        ok: true,
        status: "healthy",
        httpStatus: res.status,
        endpoint: url,
        latencyMs,
        body,
      };
    } catch (err) {
      return {
        ok: false,
        endpoint: url,
        reason: `Could not reach Crediq Core health endpoint (${err?.message || String(err)}).`,
      };
    }
  }

  /**
   * Validate tenor comparison inputs before calling the live core API.
   */
  static validateSimulationInput({ principal, annualRatePercent, interestType }) {
    const p = Number(principal);
    const r = Number(annualRatePercent);
    const t = String(interestType || "DECLINING_BALANCE").trim().toUpperCase();

    if (!Number.isFinite(p) || p < 500_000 || p > 500_000_000) {
      return {
        ok: false,
        field: "principal",
        reason: "Principal must be between Rp 500.000 and Rp 500.000.000.",
      };
    }
    if (!Number.isFinite(r) || r <= 0 || r > 60) {
      return {
        ok: false,
        field: "annualRatePercent",
        reason: "Annual interest rate must be greater than 0% and at most 60% p.a.",
      };
    }
    if (!CrediqData.INTEREST_TYPES.includes(t)) {
      return {
        ok: false,
        field: "interestType",
        reason: "Interest type must be DECLINING_BALANCE or FLAT.",
      };
    }
    return { ok: true, principal: Math.round(p), annualRatePercent: r, interestType: t };
  }

  /**
   * Call live POST https://crediq.id/public/v1/compare-tenors for deterministic amortization.
   */
  static async compareTenors(input, fetchImpl = globalThis.fetch) {
    const check = CrediqData.validateSimulationInput(input || {});
    if (!check.ok) {
      return check;
    }
    if (typeof fetchImpl !== "function") {
      return { ok: false, reason: "Fetch API is unavailable in this environment." };
    }
    const url = CrediqData.apiUrl("/public/v1/compare-tenors");
    try {
      const res = await fetchImpl(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          principal: String(check.principal),
          annual_rate: String(check.annualRatePercent / 100),
          interest_type: check.interestType,
          tenors: [3, 6, 12, 24],
        }),
      });
      const raw = await res.json().catch(() => null);
      if (!res.ok || !raw) {
        return {
          ok: false,
          status: res.status,
          endpoint: url,
          reason:
            (raw && (raw.error || raw.message)) ||
            `Crediq Core simulator returned HTTP ${res.status}.`,
        };
      }
      const list = Array.isArray(raw.comparisons)
        ? raw.comparisons
        : Array.isArray(raw.data?.comparisons)
        ? raw.data.comparisons
        : [];
      const comparisons = list.map((row) => {
        const tenorMonths = Number(row.tenor_months ?? row.tenor ?? 0);
        const monthlyPayment = Math.round(Number(row.pmt ?? row.monthly_payment ?? 0));
        const totalInterest = Math.round(Number(row.total_interest ?? 0));
        const totalPayment = Math.round(Number(row.total_payment ?? 0));
        const withinOjkCap = totalInterest <= check.principal;
        return {
          tenorMonths,
          monthlyPaymentIDR: monthlyPayment,
          totalInterestIDR: totalInterest,
          totalPaymentIDR: totalPayment,
          withinOjkCap,
        };
      });
      return {
        ok: true,
        source: "live-crediq-core",
        endpoint: url,
        input: {
          principalIDR: check.principal,
          annualRatePercent: check.annualRatePercent,
          interestType: check.interestType,
        },
        comparisons,
      };
    } catch (err) {
      return {
        ok: false,
        endpoint: url,
        reason: `Could not reach live Crediq Core simulator (${err?.message || String(err)}).`,
      };
    }
  }
}
