# n8n-nodes-fablun

Official **n8n community node** for [Fablun](https://fablun.com/?utm_source=github&utm_medium=plugin&utm_campaign=n8n) — one API key & shared USD balance for **H3 Pro Object & Character Video Swap (`$0.025/s`)** plus **H3 Max, MAGI-2, Seedance 2.5, Kling 4.0, Veo 3.1, FLUX 3, GPT Image 2, and Nano Banana**.

> **Try free:** Sign up at [fablun.com/console](https://fablun.com/console?utm_source=github&utm_medium=plugin&utm_campaign=n8n) with Google or GitHub for **$1.00 free H3 Pro credit** (~8 free 5s swaps, no card required). Top up pay-as-you-go from `$5` at [fablun.com/console#billing](https://fablun.com/console?utm_source=github&utm_medium=plugin&utm_campaign=n8n#billing) with 100% auto-refund on failed or cancelled jobs.

## Supported Operations
- **Video → Swap Product / Character (H3 Pro)**: Replace products or characters in an MP4 clip via URL or binary file upload (`/api/v3/uploads`), automatically preserving camera motion, lighting, and audio.
- **Video → Generate Video**: Text-to-Video, Image-to-Video, First/Last-Frame transitions across `h3-pro`, `h3-max`, `h3-max-turbo`, `magi-2`, `seedance-2.5`, `kling-4.0`, `veo-3.1`, and more.
- **Video → Reference to Video (H3 Pro)**: Multi-reference remixing with up to 2 videos + 4 images.
- **Image → Generate Image**: Generate or edit images across `h3-image`, `flux-3`, `gpt-image-2`, `nano-banana-pro`, `seedream-5.5`, `kling-image-4.0`.
- **Task → Get Status / Cancel Task**.
- **Account & Catalog → List Models / Quote Cost (USD) / Get Balance**.

## Installation in n8n
1. Go to **Settings → Community Nodes** in n8n.
2. Select **Install a community node** and enter `n8n-nodes-fablun`.
3. Add **Fablun API** credentials using your API key from [fablun.com/console#keys](https://fablun.com/console?utm_source=github&utm_medium=plugin&utm_campaign=n8n#keys).

## Example Templates
- [`examples/ecommerce-swap-batch.json`](./examples/ecommerce-swap-batch.json)
- [`examples/ai-video-pipeline.json`](./examples/ai-video-pipeline.json)

## License
MIT
