# n8n-nodes-fablun

**`$0.025/s` (`$0.125/5s`) Video Object Swap & Multi-Model AI Video/Image API for n8n — 12–18× cheaper than fal Recast.**

Fablun’s **n8n community node** (zero runtime dependencies, `usableAsTool: true` for AI Agents) for [Fablun](https://fablun.com/?utm_source=github&utm_medium=plugin&utm_campaign=n8n) — one API key & shared pay-as-you-go USD balance for **H3 Pro Object & Character Video Swap** plus **19+ frontier video & image models** (**H3 Max, MAGI-2, Seedance 2.5, Kling 4.0, Veo 3.1, FLUX 3, GPT Image 2, Nano Banana Pro**).

| Workflow Cost Benchmark (5s Clip) | Fablun (`n8n-nodes-fablun`) | fal.ai Recast |
| :--- | :--- | :--- |
| **Product / Object Swap (480p 5s)** | **`$0.125`** (`$0.025/s`) | `$1.50 – $2.25` (**12–18× more**) |
| **Character Swap (720p 5s)** | **`$0.260`** (`$0.052/s`) | `$1.50 – $2.25` |
| **10-Variant UGC Ad Batch (480p 5s)** | **`$1.25` total** | `$15.00 – $22.50` |
| **Failed / Cancelled Tasks** | **100% Auto-Refund** | Varies |

> **Get started in 60 seconds:** Create your API key at [fablun.com/console#keys](https://fablun.com/console?utm_source=github&utm_medium=plugin&utm_campaign=n8n#keys) and top up pay-as-you-go USD at [fablun.com/console#billing](https://fablun.com/console?utm_source=github&utm_medium=plugin&utm_campaign=n8n#billing) — no monthly subscription, balances never expire, and failed or cancelled renders refund 100% automatically.

---

## Ready-to-Import Production Templates (`templates/`)

Every template includes canvas **Sticky Notes** with unit-economics breakdowns, 3-step setup, idempotent retries, and attribution-ready links:

1. **[`templates/01-ecommerce-sku-batch-swap.json`](./templates/01-ecommerce-sku-batch-swap.json)** — **E-Commerce Batch Product Video Swap (`$0.125/SKU`)**: Reads pending SKUs from Google Sheets (or Airtable) → batch-runs H3 Pro Object Swap → writes back output MP4 URLs, render time, and exact USD cost.
2. **[`templates/02-ugc-character-swap-factory.json`](./templates/02-ugc-character-swap-factory.json)** — **Viral UGC Character & Product Swap Factory**: Web Form Trigger → expands 1–10 character/product variants → auto-retrying H3 Pro Swap → Slack campaign delivery + failure alerts.
3. **[`templates/03-multi-shot-ai-video-pipeline.json`](./templates/03-multi-shot-ai-video-pipeline.json)** — **Multi-Shot AI Commercial Pipeline**: 3-shot storyboard script → `flux-3` keyframes → `h3-pro` / `h3-max-turbo` / `magi-2` Image-to-Video & First+Last Frame animation → stitch-ready delivery manifest.

Publishing to `n8n.io/workflows`? Copy-paste titles, SEO descriptions, and tags are ready in [`templates/N8N_SUBMISSION_KIT.md`](./templates/N8N_SUBMISSION_KIT.md).

---

## Supported Operations & Production Reliability
- **Video → Swap Product / Character (H3 Pro)**: Replace products or performers in real MP4 footage via `https://` URL or binary file upload (`/api/v3/uploads` with SHA-256 deduplication), preserving hand grip, camera motion, lighting, and audio.
- **Video → Generate**: Text-to-Video, Image-to-Video, and First/Last-Frame transitions (URL or binary) across `h3-pro`, `h3-max`, `h3-max-turbo`, `magi-2`, `seedance-2.5`, `kling-4.0`, `veo-3.1`, and more.
- **Video → Reference to Video (H3 Pro)**: Multi-reference remixing with up to 2 videos + 4 images.
- **Image → Generate**: Generate or edit images across `h3-image`, `flux-3`, `gpt-image-2`, `nano-banana-pro`, `seedream-5.5`, `kling-image-4.0`.
- **Task → Get Status / Cancel**.
- **Account & Catalog → List Models / Quote Cost (USD) / Get Balance**.

### Engineered for n8n Cloud & High-Volume Batches
- **Zero Runtime Dependencies & Cloud-Safe Transport:** Uses `this.helpers.httpRequest` and `n8n-workflow`'s `sleep` (no `node:*` imports, no `fetch`, no `setTimeout`), plus `usableAsTool: true` for n8n AI Agents.
- **Normalized Downstream JSON:** Every generation returns consistent top-level fields (`taskId`, `status`, `model`, `mediaUrl`, `videoUrl`, `imageUrl`, `elapsedSeconds`, `estimatedCostUsd`, `consoleUrl`) alongside the full raw API response so Google Sheets, Airtable, Slack, and Notion mappings never break across models.
- **Resilient Long-Task Polling:** Configurable `pollIntervalSeconds` & `timeoutSeconds` (default 600s), automatic retry with `Retry-After` on `429`/`502`/`503`/`504` and transient poll hiccups, `Idempotency-Key` support, and clear EN/CN guidance for `401`/`402` errors pointing to `https://fablun.com/console`.

---

## Installation in self-hosted n8n
1. Go to **Settings → Community Nodes** in n8n.
2. Click **Install a community node** and enter **`n8n-nodes-fablun`**.
3. Add **Fablun API** credentials using your API key from [fablun.com/console#keys](https://fablun.com/console?utm_source=github&utm_medium=plugin&utm_campaign=n8n#keys).

## Release checks and npm provenance
Run `npm run build && npm run lint && npm test && npm run scan` before release. The official scanner checks the source and the packaged files locally. After publication, run `npx --ignore-scripts @n8n/scan-community-package@1.7.0 n8n-nodes-fablun@0.2.0` to verify npm provenance and attested source. n8n reviews the listing separately.

Releases are published exclusively through GitHub Actions (`.github/workflows/publish.yml`) using **npm Trusted Publishing (`id-token: write` + `npm publish --provenance --access public`)** in compliance with n8n Verified Community Nodes provenance requirements.

## License
MIT
