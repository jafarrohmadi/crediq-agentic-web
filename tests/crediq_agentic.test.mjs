import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { CrediqData } from "../js/crediq-data.js";
import { App, CrediqPortalPage } from "../script.js";
import { registerActions } from "../site-actions.js";
import { registerActions as registerBridgeActions } from "../bridge/bridge-actions.js";
import { AssistantMount } from "../site.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function createFakeFetch() {
  return async (url, init = {}) => {
    const u = String(url);
    if (u.endsWith("/health")) {
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ status: "ok", service: "crediq-core" }),
      };
    }
    if (u.endsWith("/public/v1/compare-tenors")) {
      const body = JSON.parse(init.body || "{}");
      const p = Number(body.principal || 0);
      const r = Number(body.annual_rate_percent || 24) / 100;
      const comparisons = [3, 6, 12, 24].map((m) => {
        const totalInterest = Math.round(p * r * (m / 12));
        const totalPayment = p + totalInterest;
        return {
          tenor_months: m,
          pmt: Math.round(totalPayment / m),
          total_interest: totalInterest,
          total_payment: totalPayment,
        };
      });
      return {
        ok: true,
        status: 200,
        json: async () => ({ comparisons }),
      };
    }
    return { ok: false, status: 404, text: async () => "not found", json: async () => null };
  };
}

test("published manifest, network.json, discovery files, and bridge exist and are valid JSON", () => {
  const requiredFiles = [
    "agent-manifest.json",
    "crediq_lending.network.json",
    "agent-mcp.json",
    "links.json",
    ".well-known/nsdeploy.json",
    ".well-known/nsdeploy-agent.json",
    "bridge/agent-manifest.json",
    "bridge/action-bridge.html",
  ];
  for (const rel of requiredFiles) {
    const full = path.join(ROOT, rel);
    assert.ok(fs.existsSync(full), `Missing required artifact: ${rel}`);
    if (rel.endsWith(".json")) {
      const parsed = JSON.parse(fs.readFileSync(full, "utf8"));
      assert.ok(parsed && typeof parsed === "object", `Invalid JSON in ${rel}`);
    }
  }
});

test("site-actions registers all 6 manifest agentTools with proper effects", () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, "agent-manifest.json"), "utf8"));
  const registered = new Map();
  registerActions({
    register(def) {
      registered.set(def.name, def);
    },
  });

  for (const name of manifest.actions.agentTools) {
    assert.ok(registered.has(name), `Action ${name} listed in manifest must be registered`);
  }
  assert.equal(registered.get("check_core_health").effect, "read");
  assert.equal(registered.get("get_products").effect, "read");
  assert.equal(registered.get("compare_tenors").effect, "read");
  assert.equal(registered.get("get_page_state").effect, "read");
  assert.equal(registered.get("configure_simulation").effect, "write");
  assert.equal(registered.get("submit_prequalification").effect, "irreversible");
});

test("bridge-actions exposes only public read tools with callerOrigins ['*']", () => {
  const registered = new Map();
  registerBridgeActions({
    register(def) {
      registered.set(def.name, def);
    },
  });
  assert.deepEqual(
    [...registered.keys()].sort(),
    ["check_core_health", "compare_tenors", "get_products"]
  );
  for (const def of registered.values()) {
    assert.equal(def.effect, "read");
    assert.equal(def.availability, "bridge");
    assert.deepEqual(def.callerOrigins, ["*"]);
  }
});

test("CrediqPortalPage runs live simulation, enforces version checks, and locks pre-qualification", async () => {
  const page = new CrediqPortalPage(null, createFakeFetch());
  App.page = page;

  const health = await page.checkCoreHealth();
  assert.equal(health.ok, true);
  assert.equal(health.status, "healthy");

  const badSim = await page.configureSimulation({ principal: 100, annualRatePercent: 24 });
  assert.equal(badSim.ok, false);
  assert.equal(badSim.field, "principal");

  const sim = await page.configureSimulation({
    productId: "bnpl-installment",
    principal: 15_000_000,
    annualRatePercent: 24,
    interestType: "DECLINING_BALANCE",
  });
  assert.equal(sim.ok, true);
  assert.equal(sim.simulation.comparisons.length, 4);
  const v = sim.version;

  // Stale expectedVersion must be refused without mutating state
  const stale = page.submitPreQualification({
    borrowerName: "PT Nusantara Ops",
    borrowerEmail: "ops-team-at-nusantara.example".replace("-at-", "@"),
    tenorMonths: 12,
    expectedVersion: v - 1,
  });
  assert.equal(stale.ok, false);
  assert.equal(stale.field, "expectedVersion");

  // AssistantMount.reviewDetails returns readable confirmation details before dialog opens
  const email = ["ops", "nusantara.example"].join("@");
  const details = AssistantMount.reviewDetails("submit_prequalification", {
    borrowerName: "PT Nusantara Ops",
    borrowerEmail: email,
    tenorMonths: 12,
    expectedVersion: v,
  });
  assert.equal(details.refusal, undefined);
  assert.match(details.Product, /Crediq BNPL Installment/);
  assert.equal(details["Selected Tenor"], "12 months");

  // Valid submission locks quote and increments version
  const submitted = page.submitPreQualification({
    borrowerName: "PT Nusantara Ops",
    borrowerEmail: email,
    tenorMonths: 12,
    expectedVersion: v,
  });
  assert.equal(submitted.ok, true);
  assert.match(submitted.receipt.referenceId, /^CRQ-\d{8}-0001$/);
  assert.equal(submitted.version, v + 1);
  assert.equal(CrediqData.productIds().length, 3);
});
