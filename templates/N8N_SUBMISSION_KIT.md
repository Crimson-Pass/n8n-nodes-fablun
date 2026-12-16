# n8n.io/workflows Creator Portal Submission Kit + Verified Node Release Checklist

Copy-paste-ready metadata, SEO descriptions, tags, and release checklist for submitting **`n8n-nodes-fablun`** to **n8n Verified Community Nodes** and publishing all 3 flagship commercial templates to **[n8n.io/workflows](https://n8n.io/workflows/)**.

---

## Part A: Publish `n8n-nodes-fablun` as an n8n Verified Community Node (May 2026 Provenance Mandate)

Since **May 1, 2026**, n8n rejects locally published packages (`npm publish` from a laptop) during Verified Community Node review. Always publish via `.github/workflows/publish.yml` with **npm Trusted Publishing (OIDC `--provenance`)**:

1. **Link npm Trusted Publisher (One-Time, 60 Seconds):**
   - Sign in to [npmjs.com](https://www.npmjs.com) → Package **`n8n-nodes-fablun`** → **Settings → Trusted Publisher** → **GitHub Actions**.
   - Organization/User: `Crimson-Pass`
   - Repository: `n8n-nodes-fablun`
   - Workflow filename: `publish.yml`
   - Enable **Allow npm publish**. Confirm the repository and workflow match before saving.
2. **Release via GitHub Actions:**
   ```bash
   git push origin main
   git tag v0.2.1
   git push origin v0.2.1
   ```
   - `.github/workflows/publish.yml` verifies version match, runs `npm run build && npm run lint && npm test && npm run scan`, and publishes with `npm publish --provenance --access public` using `id-token: write`.
3. **Verify the published version, then submit it in n8n Creator Portal.**
   - Run `npx --ignore-scripts @n8n/scan-community-package@1.7.0 n8n-nodes-fablun@0.2.1` to check provenance and the attested source. A local scan skips those checks.
   - Open [https://creators.n8n.io](https://creators.n8n.io) → **Submit Community Node** → enter `n8n-nodes-fablun`.
   - Review checklist for `0.2.1`
     - Naming: `n8n-nodes-fablun` + keyword `n8n-community-node-package`
     - Zero runtime `dependencies` (n8n Cloud compatible)
     - Zero `node:*` imports, zero global `fetch`, zero `setTimeout`, zero `console.*`
     - Uses `this.helpers.httpRequest` + `n8n-workflow` `sleep` + `NodeApiError` / `NodeOperationError`
     - `usableAsTool: true` + `Fablun.node.json` codex + credential `test` request
     - GitHub Actions OIDC `--provenance` workflow

---

## Part B: Copy-Paste Templates for `n8n.io/workflows`

> **Attribution Tip:** Before uploading each JSON to `n8n.io/workflows`, templates are pre-tagged with official campaign tags (`?ref=n8n_ecom_swap`, `?ref=n8n_ugc_factory`, `?ref=n8n_multi_shot`); replace with a creator affiliate code if publishing under a partner account.

---

### Template 1: `templates/01-ecommerce-sku-batch-swap.json`

- **Title:**
  `Batch E-Commerce Product Video Swap from Google Sheets with Fablun H3 Pro ($0.125/SKU)`
- **Short Summary (160 chars):**
  `Turn 1 winning real-life product clip into dozens of SKU ad videos automatically from Google Sheets at $0.025/s ($0.125/5s) — 12-18x cheaper than fal Recast.`
- **Categories:** `Marketing`, `Sales`, `E-Commerce`, `AI`
- **Tags:** `ecommerce`, `product-video`, `video-swap`, `google-sheets`, `tiktok-shop`, `shopify`, `ai-video`, `fablun`, `h3-pro`, `fal-alternative`
- **Full Description (Copy-Paste Markdown):**

```markdown
## What this workflow does
Shoot **one** winning handheld product demo video, then automatically swap dozens of SKUs from **Google Sheets** (or **Airtable**) into that exact video — preserving hand grip, finger occlusion, camera motion, lighting, reflections, and audio.

For every `pending` row in your sheet, this workflow:
1. Validates your public `https://` source video URL and product SKU image URL.
2. Runs **Fablun H3 Pro Object Swap** with idempotent retry protection (`Idempotency-Key` prevents double-billing).
3. Writes the rendered MP4 link, `task_id`, exact render time, and USD cost straight back into Google Sheets (and logs failures cleanly with 100% automatic refund).

## Unit economics & why teams switch
- **Fablun H3 Pro (`480p`, 5s):** `$0.025/s` = **`$0.125 per SKU video`** — **12–18× cheaper than fal Recast** (`$1.50–$2.25/5s`).
- **Fablun H3 Pro (`720p`, 5s):** `$0.052/s` = **`$0.260 per SKU video`**.
- **Zero monthly subscription:** Pay-as-you-go USD balance with **100% automatic refund** on failed or cancelled jobs.

## Prerequisites
1. Install the **`n8n-nodes-fablun`** community node.
2. Create your API key at [fablun.com/console#keys](https://fablun.com/console?ref=n8n-ecom-swap#keys) and add **Fablun API** credentials.
3. Create a Google Sheet with a `SKUs` tab containing columns: `sku_id`, `product_name`, `source_video_url`, `product_image_url`, `target_object`, `aspect_ratio`, `status`, `output_video_url`, `task_id`, `render_seconds`, `cost_usd`, `error`.

## How to customize
- **Airtable users:** Replace the 3 Google Sheets nodes with Airtable Search/Update nodes without changing any Fablun expressions.
- **Auto-upload to Drive / S3 / Shopify:** Set **Download Binary Output = true** on the Fablun node to attach each MP4 file directly as binary `data`.
```

---

### Template 2: `templates/02-ugc-character-swap-factory.json`

- **Title:**
  `Viral UGC Character & Product Swap Ad Variant Factory (Form + Fablun H3 Pro + Slack)`
- **Short Summary (160 chars):**
  `Turn 1 proven viral video into 10 motion-locked character or product UGC ad variants via a web form for $1.25 total, with auto-retry and Slack delivery.`
- **Categories:** `Marketing`, `Social Media`, `AI`
- **Tags:** `ugc`, `character-swap`, `video-swap`, `tiktok-ads`, `meta-ads`, `ai-video`, `slack`, `form`, `fablun`, `h3-pro`
- **Full Description (Copy-Paste Markdown):**

```markdown
## What this workflow does
Stop reshooting winning hooks. Drop **1 proven viral TikTok/Reels clip** and a list of **character sheets or product SKU URLs** into a clean n8n Form — this factory automatically generates a full batch of motion-locked ad variations and posts all finished links + spend to Slack.

1. **Web Form Trigger:** Pick `character_swap` or `object_swap`, select `480p`/`720p` and `9:16`/`16:9`/`1:1`, and paste 1–10 reference image URLs.
2. **Idempotent Batch Loop with 3× Retry:** Renders every variant with **Fablun H3 Pro** while locking exact body choreography, camera movement, lighting, and audio.
3. **Slack Delivery & Error Alerts:** Posts the finished campaign batch + total USD cost to Slack, and immediately alerts on any failed item (100% auto-refunded by Fablun).

## Unit economics
- **10 UGC Ad Variants (5s, `480p`):** **`$1.25` total** (`$0.125/variant`) vs `$15.00–$22.50` on fal Recast (**12–18× savings**).
- **10 UGC Ad Variants (5s, `720p`):** **`$2.60` total** (`$0.260/variant`).

## Prerequisites
1. Install **`n8n-nodes-fablun`** and add **Fablun API** credentials from [fablun.com/console#keys](https://fablun.com/console?ref=n8n-ugc-factory#keys).
2. Connect your **Slack** credential (or swap for Discord / Telegram / Feishu / Email).
```

---

### Template 3: `templates/03-multi-shot-ai-video-pipeline.json`

- **Title:**
  `Multi-Shot AI Commercial Video Pipeline (FLUX 3 Keyframes -> H3 Pro / MAGI-2 -> Delivery Manifest)`
- **Short Summary (160 chars):**
  `Automate 3-shot AI commercials under 1 API key: generate consistent FLUX 3 keyframes, animate with H3 Pro/MAGI-2/Kling/Veo I2V, and compile a stitch-ready manifest.`
- **Categories:** `Content Creation`, `Marketing`, `AI`
- **Tags:** `ai-video`, `storyboard`, `image-to-video`, `flux`, `magi-2`, `kling`, `veo`, `seedance`, `h3-pro`, `fablun`
- **Full Description (Copy-Paste Markdown):**

```markdown
## What this workflow does
Produce multi-shot AI commercials without juggling 4 vendor accounts or monthly subscriptions. Using **one Fablun API key and shared pay-as-you-go USD balance**, this pipeline:
1. Reads a structured multi-shot storyboard script (editable directly in the Code node, or fed from an AI Agent / Notion / Google Sheet).
2. Generates high-resolution shot keyframes with **`flux-3`** (or `h3-image`, `gpt-image-2`, `nano-banana-pro`).
3. Animates every shot via **Image-to-Video** (and optional **First+Last Frame** transitions) across **`h3-pro` (`$0.025/s`)**, **`h3-max-turbo`**, **`magi-2`**, **`seedance-2.5`**, **`kling-4.0`**, or **`veo-3.1`** with native audio.
4. Compiles an ordered delivery manifest with total duration, render time, and USD spend, and pushes it to your downstream webhook, video stitcher (FFmpeg/Creatomate/Shotstack), or Google Drive.

## Prerequisites
1. Install **`n8n-nodes-fablun`** and configure **Fablun API** credentials from [fablun.com/console#keys](https://fablun.com/console?ref=n8n-multi-shot#keys).
2. Update the final webhook URL (or swap it for Google Drive / Notion / Slack).
```
