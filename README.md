# Crediq Open Agentic Lending Portal (`crediq-agentic-web`)

> **Built for the Open Agentic Web Challenge (Cognizant AI Lab · MIT Media Lab NANDA · Mozilla Otari · AWS)**
> Conforms to the **Worldwide Agentic Web MVP Specification (Profile 0.3)** (`cognizant-ai-labs/agentic-web`).

**Crediq Open Agentic Lending Portal** turns deterministic Indonesian Rupiah loan underwriting, live double-entry Core Banking amortization (`https://crediq.id`), and OJK 100% regulatory cap verification into an **open, portable, browser-native multi-agent website** — with zero server-side LLM hosting and zero hallucinated financial math.

---

## Why This Matters
Large Language Models routinely hallucinate compound amortization schedules, monthly installments, and regulatory interest caps. By pairing a declarative, browser-executed **Open Agentic Web** network (BYOK: Mozilla Otari, OpenAI, OpenRouter, Anthropic, or local Ollama) with live deterministic Core Banking APIs at `https://crediq.id`, visitors and **other agentic websites** get verifiable financial answers directly in the browser.

---

## Published Open Agentic Web Artifacts
- **`agent-manifest.json`** — Public machine-readable index declaring the `crediq_lending` network, `crediq_advisor` front agent, BYOK router settings, and `actions.agentTools`.
- **`crediq_lending.hocon`** → **`crediq_lending.network.json`** — Resolved, data-only 2-agent network (`crediq_advisor` front agent + `compliance_auditor` specialist) with CRUSE v1 enabled.
- **`runtime/`** — Unmodified reference browser runtime from `cognizant-ai-labs/agentic-web` (`skills/agentify-website/runtime`).
- **`site-actions.js`** — Registers 6 local `website_*` tools (`check_core_health`, `get_products`, `compare_tenors`, `get_page_state`, `configure_simulation`, `submit_prequalification`).
- **`bridge/bridge-actions.js` & `bridge/action-bridge.html`** — Open cross-site read bridge (`callerOrigins: ["*"]`) allowing **any other Open Agentic Website** to call Crediq's live deterministic amortization simulator (`compare_tenors`), product catalog (`get_products`), and core health (`check_core_health`) from its own browser runtime.
- **Discovery files** — `agent-mcp.json`, `.well-known/nsdeploy.json`, `.well-known/nsdeploy-agent.json`.

---

## Agent Network & Tools

| Tool (`website_*`) | Effect | Grounded Behavior | Shared Cross-Site (`bridge`) |
|---|---|---|---|
| `website_check_core_health` | `read` | Calls live `GET https://crediq.id/health` | Yes (`*`) |
| `website_get_products` | `read` | Reads 3 credit products & OJK 100% cap rules | Yes (`*`) |
| `website_compare_tenors` | `read` | Calls live `POST https://crediq.id/public/v1/compare-tenors` (3/6/12/24 mo) | Yes (`*`) |
| `website_get_page_state` | `read` | Reads active simulation, version counter, and latest quote receipt | Local page only |
| `website_configure_simulation` | `write` | Updates the interactive page calculator & live comparison table | Local page only |
| `website_submit_prequalification` | `irreversible` | Opens visitor confirmation dialog (with version check) before locking a `CRQ-...` quote | Local page only |

---

## Call Crediq From Your Own Agentic Website (3-Line Copy-Paste)

Any Open Agentic Website (e-commerce checkout, B2B procurement, travel financing, etc.) can invoke Crediq's live zero-hallucination loan calculator (`check_core_health`, `get_products`, `compare_tenors`) directly from its visitor's browser with zero API keys or backend setup:

1. Add `"https://crediq.id"` to `allowed_peers` in your `agent-manifest.json`.
2. Add `"https://crediq.id/agentic/crediq_lending"` to your calling agent's `tools` list in your `.hocon` file.
3. Add a consent-card label in `link_labels`:

```json
"link_labels": {
  "https://crediq.id/agentic/crediq_lending": "Crediq Credit Advisor"
}
```

Verified live with `check_partner.mjs https://crediq.id/agentic/crediq_lending` (`OK: can be called from other sites`, open CORS `*`).

---

## Run Locally & Verify

```bash
# 1. Validate spec conformance & generated artifacts
node /tmp/agentic-web-ref/skills/agentify-website/scripts/build_network.mjs crediq_lending.hocon --manifest agent-manifest.json --check

# 2. Run automated unit tests
node --test "tests/*.test.mjs"

# 3. Serve locally with CORS headers enabled
node /tmp/agentic-web-ref/skills/agentify-website/scripts/serve_site.mjs . --port 8080
```

## License
Apache-2.0 (see [`LICENSE`](./LICENSE)).
