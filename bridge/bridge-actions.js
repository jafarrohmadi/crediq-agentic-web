// Cross-site Open Agentic Web bridge actions shared by Crediq with ANY other agentic website.
// Only public, read-only deterministic tools are exposed here (callerOrigins: ["*"]).
// Never imports script.js or touches DOM because the bridge runs in a headless iframe.
import { CrediqData } from "../js/crediq-data.js";

class BridgeActions {
  static EVERY_SITE = ["*"];

  static registerActions(actions) {
    actions.register(BridgeActions.checkCoreHealthAction());
    actions.register(BridgeActions.getProductsAction());
    actions.register(BridgeActions.compareTenorsAction());
  }

  static checkCoreHealthAction() {
    return {
      name: "check_core_health",
      description:
        "Check live connectivity and latency of the Crediq Core Lending Engine (GET https://crediq.id/health). Read-only public telemetry.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
      execute: () => CrediqData.checkCoreHealth(),
    };
  }

  static getProductsAction() {
    return {
      name: "get_products",
      description:
        "Read the public Crediq credit product catalog (BNPL Installment, VaultCard Corporate Virtual Card, Working Capital Bullet Line), principal limits, supported tenors, and OJK 100% cap rules.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
      execute: () => ({
        ok: true,
        products: CrediqData.PRODUCTS.map((p) => ({ ...p })),
        compliance: { ...CrediqData.COMPLIANCE },
      }),
    };
  }

  static compareTenorsAction() {
    return {
      name: "compare_tenors",
      description:
        "Run a live deterministic amortization comparison across 3, 6, 12, and 24 months via POST https://crediq.id/public/v1/compare-tenors. Returns exact IDR monthly installments, total interest, total repayable, and OJK 100% cap compliance.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["principal", "annualRatePercent"],
        properties: {
          principal: {
            type: "number",
            minimum: 500000,
            maximum: 500000000,
            description: "Loan principal in IDR (500000 to 500000000).",
          },
          annualRatePercent: {
            type: "number",
            minimum: 1,
            maximum: 60,
            description: "Annual interest rate percentage (1 to 60).",
          },
          interestType: {
            type: "string",
            enum: CrediqData.INTEREST_TYPES,
            description: "DECLINING_BALANCE or FLAT.",
          },
        },
      },
      execute: (args) => CrediqData.compareTenors(args),
    };
  }
}

export const registerActions = BridgeActions.registerActions;
