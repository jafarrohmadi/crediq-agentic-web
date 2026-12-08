// Interactive Crediq Open Agentic Lending Portal controller.
// Exports App.page so site-actions.js, site.js, and the manual UI share one state & rule set.
import { CrediqData } from "./js/crediq-data.js";

export class CrediqPortalPage {
  constructor(doc = typeof document !== "undefined" ? document : null, fetchImpl = globalThis.fetch) {
    this.doc = doc;
    this.fetchImpl = fetchImpl;
    this.version = 0;
    this.selectedProductId = CrediqData.PRODUCTS[0].id;
    this.simulation = {
      principalIDR: 15_000_000,
      annualRatePercent: 24,
      interestType: "DECLINING_BALANCE",
      comparisons: [],
      lastError: null,
      lastUpdatedAt: null,
    };
    this.health = {
      status: "unchecked",
      endpoint: CrediqData.apiUrl("/health"),
      latencyMs: null,
    };
    this.latestPreQualification = null;
    this.quoteSeq = 1;
  }

  productIds() {
    return CrediqData.productIds();
  }

  getState() {
    const product = CrediqData.findProduct(this.selectedProductId);
    return {
      version: this.version,
      siteName: "Crediq Open Agentic Lending Portal",
      coreApiOrigin: CrediqData.API_ORIGIN,
      health: { ...this.health },
      selectedProductId: this.selectedProductId,
      selectedProduct: product ? { ...product } : null,
      products: CrediqData.PRODUCTS.map((p) => ({ ...p })),
      compliance: { ...CrediqData.COMPLIANCE },
      simulation: {
        principalIDR: this.simulation.principalIDR,
        annualRatePercent: this.simulation.annualRatePercent,
        interestType: this.simulation.interestType,
        comparisons: this.simulation.comparisons.map((c) => ({ ...c })),
        lastError: this.simulation.lastError,
        lastUpdatedAt: this.simulation.lastUpdatedAt,
      },
      latestPreQualification: this.latestPreQualification
        ? { ...this.latestPreQualification }
        : null,
    };
  }

  async checkCoreHealth() {
    const res = await CrediqData.checkCoreHealth(this.fetchImpl);
    if (res.ok) {
      this.health = {
        status: "healthy",
        endpoint: res.endpoint,
        latencyMs: res.latencyMs,
      };
    } else {
      this.health = {
        status: "unreachable",
        endpoint: res.endpoint || CrediqData.apiUrl("/health"),
        latencyMs: null,
      };
    }
    this.renderHealth();
    return res;
  }

  async configureSimulation({ principal, annualRatePercent, interestType, productId } = {}) {
    if (productId) {
      const matched = CrediqData.findProduct(productId);
      if (!matched) {
        return { ok: false, field: "productId", reason: `Unknown productId "${productId}".` };
      }
      this.selectedProductId = matched.id;
    }

    const nextPrincipal =
      principal !== undefined && principal !== null ? principal : this.simulation.principalIDR;
    const nextRate =
      annualRatePercent !== undefined && annualRatePercent !== null
        ? annualRatePercent
        : this.simulation.annualRatePercent;
    const nextType = interestType || this.simulation.interestType;

    const liveRes = await CrediqData.compareTenors(
      {
        principal: nextPrincipal,
        annualRatePercent: nextRate,
        interestType: nextType,
      },
      this.fetchImpl
    );

    if (!liveRes.ok) {
      this.simulation.lastError = liveRes.reason;
      this.renderSimulation();
      return liveRes;
    }

    this.simulation = {
      principalIDR: liveRes.input.principalIDR,
      annualRatePercent: liveRes.input.annualRatePercent,
      interestType: liveRes.input.interestType,
      comparisons: liveRes.comparisons,
      lastError: null,
      lastUpdatedAt: new Date().toISOString(),
    };
    this.version += 1;
    this.syncInputsFromState();
    this.renderProducts();
    this.renderSimulation();
    return {
      ok: true,
      version: this.version,
      simulation: {
        ...this.simulation,
        comparisons: this.simulation.comparisons.map((c) => ({ ...c })),
      },
    };
  }

  /**
   * Read-only validation shared by both reviewDetails (before confirmation dialog)
   * and submitPreQualification (before mutating state).
   */
  checkPreQualification(args = {}) {
    const {
      borrowerName,
      borrowerEmail,
      productId,
      tenorMonths,
      expectedVersion,
    } = args;

    const name = String(borrowerName || "").trim();
    if (name.length < 2 || name.length > 80) {
      return {
        ok: false,
        field: "borrowerName",
        reason: "Please provide a borrower or company name (2 to 80 characters).",
      };
    }

    const email = String(borrowerEmail || "").trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return {
        ok: false,
        field: "borrowerEmail",
        reason: "Please provide a valid contact email address.",
      };
    }

    const chosenProductId = productId || this.selectedProductId;
    const product = CrediqData.findProduct(chosenProductId);
    if (!product) {
      return {
        ok: false,
        field: "productId",
        reason: `Unknown product "${chosenProductId}". Choose one of: ${CrediqData.productIds().join(", ")}.`,
      };
    }

    const principal = this.simulation.principalIDR;
    if (principal < product.minPrincipalIDR || principal > product.maxPrincipalIDR) {
      return {
        ok: false,
        field: "principal",
        reason: `${product.name} supports principal between ${CrediqData.formatIDR(
          product.minPrincipalIDR
        )} and ${CrediqData.formatIDR(product.maxPrincipalIDR)}. Update the simulation first.`,
      };
    }

    const tenor = Number(tenorMonths);
    if (!product.supportedTenorsMonths.includes(tenor)) {
      return {
        ok: false,
        field: "tenorMonths",
        reason: `${product.name} supports tenors of ${product.supportedTenorsMonths.join(", ")} months.`,
      };
    }

    if (expectedVersion !== undefined && Number(expectedVersion) !== this.version) {
      return {
        ok: false,
        field: "expectedVersion",
        reason: `The simulation changed on the page (current version is ${this.version}, got ${expectedVersion}). Read the latest state and try again.`,
      };
    }

    const matchedQuote = this.simulation.comparisons.find((c) => c.tenorMonths === tenor) || null;
    if (!matchedQuote) {
      return {
        ok: false,
        field: "simulation",
        reason:
          "Run a live tenor comparison first so the borrower sees deterministic monthly installments before submitting.",
      };
    }

    return {
      ok: true,
      normalized: {
        borrowerName: name,
        borrowerEmail: email,
        product,
        principalIDR: principal,
        annualRatePercent: this.simulation.annualRatePercent,
        interestType: this.simulation.interestType,
        tenorMonths: tenor,
        monthlyPaymentIDR: matchedQuote.monthlyPaymentIDR,
        totalInterestIDR: matchedQuote.totalInterestIDR,
        totalPaymentIDR: matchedQuote.totalPaymentIDR,
        withinOjkCap: matchedQuote.withinOjkCap,
      },
    };
  }

  submitPreQualification(args = {}) {
    const checked = this.checkPreQualification(args);
    if (!checked.ok) {
      return checked;
    }
    const n = checked.normalized;
    const refId = `CRQ-${new Date().toISOString().slice(0, 10).replace(/-/g, "")}-${String(
      this.quoteSeq++
    ).padStart(4, "0")}`;

    const receipt = {
      referenceId: refId,
      status: "PRE_QUALIFIED_QUOTE",
      createdAt: new Date().toISOString(),
      borrowerName: n.borrowerName,
      borrowerEmail: n.borrowerEmail,
      productId: n.product.id,
      productName: n.product.name,
      repaymentStructure: n.product.repaymentStructure,
      principalIDR: n.principalIDR,
      annualRatePercent: n.annualRatePercent,
      interestType: n.interestType,
      tenorMonths: n.tenorMonths,
      monthlyPaymentIDR: n.monthlyPaymentIDR,
      totalInterestIDR: n.totalInterestIDR,
      totalPaymentIDR: n.totalPaymentIDR,
      withinOjkCap: n.withinOjkCap,
      nextStep:
        "Deterministic quote locked. Final KYC and loan disbursement occur in the authenticated Crediq Operations Console.",
    };

    this.latestPreQualification = receipt;
    this.version += 1;
    this.renderReceipt();
    return { ok: true, version: this.version, receipt };
  }

  bindDom() {
    if (!this.doc) return;
    this.renderProducts();
    this.syncInputsFromState();
    this.renderHealth();
    this.renderReceipt();

    const simForm = this.doc.querySelector("#sim-form");
    if (simForm) {
      simForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const principal = this.doc.querySelector("#sim-principal")?.value;
        const rate = this.doc.querySelector("#sim-rate")?.value;
        const interestType = this.doc.querySelector("#sim-type")?.value;
        await this.configureSimulation({
          principal: Number(principal),
          annualRatePercent: Number(rate),
          interestType,
        });
      });
    }

    const prequalForm = this.doc.querySelector("#prequal-form");
    if (prequalForm) {
      prequalForm.addEventListener("submit", (e) => {
        e.preventDefault();
        const borrowerName = this.doc.querySelector("#pq-name")?.value || "";
        const borrowerEmail = this.doc.querySelector("#pq-email")?.value || "";
        const tenorMonths = Number(this.doc.querySelector("#pq-tenor")?.value || 6);
        const res = this.submitPreQualification({
          borrowerName,
          borrowerEmail,
          productId: this.selectedProductId,
          tenorMonths,
          expectedVersion: this.version,
        });
        const errEl = this.doc.querySelector("#pq-error");
        if (errEl) {
          errEl.textContent = res.ok ? "" : res.reason;
          errEl.hidden = Boolean(res.ok);
        }
      });
    }

    // Load initial live telemetry and default tenor comparison without blocking page load
    void this.checkCoreHealth();
    void this.configureSimulation({});
  }

  syncInputsFromState() {
    if (!this.doc) return;
    const pEl = this.doc.querySelector("#sim-principal");
    const rEl = this.doc.querySelector("#sim-rate");
    const tEl = this.doc.querySelector("#sim-type");
    if (pEl) pEl.value = String(this.simulation.principalIDR);
    if (rEl) rEl.value = String(this.simulation.annualRatePercent);
    if (tEl) tEl.value = this.simulation.interestType;
  }

  renderHealth() {
    if (!this.doc) return;
    const badge = this.doc.querySelector("#core-health-badge");
    if (!badge) return;
    if (this.health.status === "healthy") {
      badge.textContent = `Core Live · 200 OK (${this.health.latencyMs ?? 0}ms)`;
      badge.dataset.state = "healthy";
    } else if (this.health.status === "unreachable") {
      badge.textContent = "Core Unreachable";
      badge.dataset.state = "error";
    } else {
      badge.textContent = "Checking Crediq Core…";
      badge.dataset.state = "loading";
    }
  }

  renderProducts() {
    if (!this.doc) return;
    const grid = this.doc.querySelector("#product-grid");
    if (!grid) return;
    grid.innerHTML = "";
    for (const p of CrediqData.PRODUCTS) {
      const card = this.doc.createElement("button");
      card.type = "button";
      card.className = `product-card${p.id === this.selectedProductId ? " active" : ""}`;
      card.dataset.productId = p.id;
      card.innerHTML = `
        <div class="p-top">
          <span class="p-tag">${p.repaymentStructure.replace(/_/g, " ")}</span>
          <span class="p-rate">${p.defaultAnnualRatePercent}% p.a.</span>
        </div>
        <h3>${p.name}</h3>
        <p>${p.summary}</p>
        <div class="p-meta">
          <span>${CrediqData.formatIDR(p.minPrincipalIDR)} – ${CrediqData.formatIDR(p.maxPrincipalIDR)}</span>
          <span>OJK 100% Cap</span>
        </div>
      `;
      card.addEventListener("click", () => {
        void this.configureSimulation({
          productId: p.id,
          annualRatePercent: p.defaultAnnualRatePercent,
          interestType: p.interestType,
        });
      });
      grid.appendChild(card);
    }
  }

  renderSimulation() {
    if (!this.doc) return;
    const tbody = this.doc.querySelector("#sim-tbody");
    const errEl = this.doc.querySelector("#sim-error");
    const metaEl = this.doc.querySelector("#sim-meta");
    if (errEl) {
      errEl.textContent = this.simulation.lastError || "";
      errEl.hidden = !this.simulation.lastError;
    }
    if (metaEl) {
      metaEl.textContent = `${CrediqData.formatIDR(this.simulation.principalIDR)} · ${
        this.simulation.annualRatePercent
      }% p.a. · ${this.simulation.interestType.replace(/_/g, " ")} · Live from crediq.id`;
    }
    if (!tbody) return;
    tbody.innerHTML = "";
    const maxTotal = Math.max(
      1,
      ...this.simulation.comparisons.map((c) => c.totalPaymentIDR || 0)
    );
    for (const row of this.simulation.comparisons) {
      const tr = this.doc.createElement("tr");
      const barPct = Math.round((row.totalPaymentIDR / maxTotal) * 100);
      tr.innerHTML = `
        <td><strong>${row.tenorMonths} months</strong></td>
        <td>${CrediqData.formatIDR(row.monthlyPaymentIDR)}</td>
        <td>${CrediqData.formatIDR(row.totalInterestIDR)}</td>
        <td>
          <strong>${CrediqData.formatIDR(row.totalPaymentIDR)}</strong>
          <div class="bar-track"><div class="bar-fill" style="width:${barPct}%"></div></div>
        </td>
        <td><span class="cap-badge ${row.withinOjkCap ? "ok" : "warn"}">${
        row.withinOjkCap ? "OJK Compliant" : "Exceeds Cap"
      }</span></td>
      `;
      tbody.appendChild(tr);
    }
  }

  renderReceipt() {
    if (!this.doc) return;
    const box = this.doc.querySelector("#prequal-receipt");
    if (!box) return;
    if (!this.latestPreQualification) {
      box.hidden = true;
      return;
    }
    const r = this.latestPreQualification;
    box.hidden = false;
    box.innerHTML = `
      <div class="receipt-head">
        <strong>Pre-Qualification Quote Locked</strong>
        <code>${r.referenceId}</code>
      </div>
      <dl class="receipt-grid">
        <div><dt>Borrower</dt><dd>${r.borrowerName} (${r.borrowerEmail})</dd></div>
        <div><dt>Product</dt><dd>${r.productName}</dd></div>
        <div><dt>Principal &amp; Tenor</dt><dd>${CrediqData.formatIDR(r.principalIDR)} · ${r.tenorMonths} months (${r.annualRatePercent}% p.a.)</dd></div>
        <div><dt>Monthly Installment</dt><dd><strong>${CrediqData.formatIDR(r.monthlyPaymentIDR)}</strong> (Total: ${CrediqData.formatIDR(r.totalPaymentIDR)})</dd></div>
      </dl>
      <p class="receipt-note">${r.nextStep}</p>
    `;
  }
}

export class App {
  static page = new CrediqPortalPage();
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => App.page.bindDom());
  } else {
    App.page.bindDom();
  }
}
