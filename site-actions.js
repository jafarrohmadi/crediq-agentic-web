// Registers Crediq Open Agentic Lending Portal operations with the browser agent runtime.
// Only names listed in agent-manifest.json -> actions.agentTools become website_<name> tools.
import { App } from "./script.js";
import { CrediqData } from "./js/crediq-data.js";

class SiteActions {
  static registerActions(actions) {
    actions.register(SiteActions.checkCoreHealthAction());
    actions.register(SiteActions.getProductsAction());
    actions.register(SiteActions.compareTenorsAction());
    actions.register(SiteActions.getPageStateAction());
    actions.register(SiteActions.configureSimulationAction());
    actions.register(SiteActions.submitPreQualificationAction());
  }

  static checkCoreHealthAction() {
    return {
      name: "check_core_health",
      description:
        "Check live connectivity and latency of the Crediq Core Lending Engine (GET https://crediq.id/health). Read-only; changes nothing.",
      effect: "read",
      inputSchema: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
      execute: () => App.page.checkCoreHealth(),
    };
  }

  static getProductsAction() {
    return {
      name: "get_products",
      description:
        "Read the Crediq credit product catalog (BNPL Installment, VaultCard Corporate Virtual Card, Working Capital Bullet Line), principal limits, supported tenors, and OJK 100% cap compliance rules. Call before answering product or compliance questions.",
      effect: "read",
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
        "Run a live deterministic amortization comparison across 3, 6, 12, and 24 months via POST https://crediq.id/public/v1/compare-tenors without modifying page state. Use this to quote exact monthly installments, total interest, total repayable, and OJK 100% cap compliance.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["principal", "annualRatePercent"],
        properties: {
          principal: {
            type: "number",
            minimum: 500000,
            maximum: 500000000,
            description: "Loan principal in Indonesian Rupiah (IDR), between 500000 and 500000000.",
          },
          annualRatePercent: {
            type: "number",
            minimum: 1,
            maximum: 60,
            description: "Annual interest rate percentage (e.g. 24 for 24% p.a.).",
          },
          interestType: {
            type: "string",
            enum: CrediqData.INTEREST_TYPES,
            description: "DECLINING_BALANCE (annuity) or FLAT. Defaults to DECLINING_BALANCE.",
          },
        },
      },
      execute: (args) => CrediqData.compareTenors(args, App.page.fetchImpl),
    };
  }

  static getPageStateAction() {
    return {
      name: "get_page_state",
      description:
        "Read the current selected product, visible loan simulator configuration, latest live comparison results, page version counter, and latest pre-qualification receipt. Call again in any turn that needs the current page version or state.",
      effect: "read",
      inputSchema: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
      execute: () => App.page.getState(),
    };
  }

  static configureSimulationAction() {
    return {
      name: "configure_simulation",
      description:
        "Update the visible loan simulator on this page (selected product, principal in IDR, annual interest rate, interest method) and fetch fresh live 3/6/12/24-month amortization rows from Crediq Core. Reversible UI update; returns the new page version.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          productId: {
            type: "string",
            enum: CrediqData.productIds(),
            description: "Optional product ID from website_get_products.",
          },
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
      execute: (args) => App.page.configureSimulation(args),
    };
  }

  static submitPreQualificationAction() {
    return {
      name: "submit_prequalification",
      description:
        "Lock a deterministic loan pre-qualification quote for the current simulation on this page. First ask the visitor for their borrowerName, borrowerEmail, and preferred tenorMonths. In the turn you call this, call website_get_page_state (or website_configure_simulation) first to obtain the current expectedVersion. The browser asks the visitor to confirm before locking the quote.",
      effect: "irreversible",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["borrowerName", "borrowerEmail", "tenorMonths", "expectedVersion"],
        properties: {
          borrowerName: {
            type: "string",
            minLength: 2,
            maxLength: 80,
            description: "Full name or company name provided by the visitor.",
          },
          borrowerEmail: {
            type: "string",
            minLength: 5,
            maxLength: 120,
            description: "Contact email address provided by the visitor.",
          },
          productId: {
            type: "string",
            enum: CrediqData.productIds(),
            description: "Optional product ID; defaults to the currently selected product on the page.",
          },
          tenorMonths: {
            type: "integer",
            enum: [3, 6, 12, 24],
            description: "Chosen repayment tenor in months (must be supported by the selected product).",
          },
          expectedVersion: {
            type: "integer",
            minimum: 0,
            description: "Current page version from website_get_page_state or website_configure_simulation in this turn.",
          },
        },
      },
      execute: (args) => App.page.submitPreQualification(args),
    };
  }
}

export const registerActions = SiteActions.registerActions;
