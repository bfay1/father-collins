# Google Cloud Hosting Comparison — Project `father-collins`

Audit date: 2026-12-24 (read-only `gcloud` inspection only; zero cloud changes made).

## Live GCP Project State (Observed)

- **Active `gcloud` account:** Project owner (`roles/owner` on `father-collins`)
- **Project ID / Number / State:** `father-collins` / `169053515359` / `ACTIVE` (created `2026-12-24T23:31:20Z`)
- **Billing:** Enabled (active billing account attached)
- **Existing Cloud Storage buckets:** None (`0 items`)
- **Explicit project pinning:** Every deploy script explicitly passes `--project=father-collins` so it never depends on the local `gcloud` default project.
- **Relevant hosting APIs:** `storage.googleapis.com` is already enabled. `firebase.googleapis.com`, `firebasehosting.googleapis.com`, `run.googleapis.com`, `artifactregistry.googleapis.com`, `cloudbuild.googleapis.com`, and `compute.googleapis.com` are all available to enable once a hosting option is approved.

## Option Comparison

| Criterion | Option A: Firebase Hosting (attached to `father-collins`) | Option B: Cloud Run serving static files (nginx/Caddy container) | Option C: Cloud Storage + Global HTTPS Load Balancer + Cloud CDN |
|---|---|---|---|
| **Monthly floor cost (low traffic)** | **$0.00/mo** (Blaze plan keeps the free allowance: 10 GB storage, 360 MB/day transfer; overage $0.026/GB storage, $0.15/GB egress) | **$0.00/mo** inside Always-Free tier (2M requests/mo, 180k vCPU-s, 360k GiB-s, scale-to-zero; Artifact Registry first 0.5 GB free vs. ~20 MB image) | **~$18.25/mo minimum** ($0.025/hr x 730 hrs for the External Application Load Balancer forwarding rule alone) + storage/egress |
| **Global CDN & latency** | Built-in global edge CDN; zero cold starts | Single region (e.g., `us-east1`); ~150-400 ms cold start after idle unless LB+CDN ($18+/mo) is added | Built-in with Cloud CDN |
| **Automatic HTTPS & custom domain** | Automatic free TLS on `father-collins.web.app` + free auto-managed TLS on custom domains via DNS TXT/A records | Automatic TLS on `*.run.app`; custom domains via Cloud Run Domain Mappings (`us-east1`) or $18+/mo LB | Manual static IP + Google-managed SSL cert + LB forwarding rule |
| **20-year maintenance burden** | **Lowest** — pure static file upload, zero container OS/webserver patching | Low, but container base image should be refreshed periodically | High standing cost (~$219/yr) + 7+ networking resources |
| **One-command repeatable deploy** | `npx firebase-tools deploy --only hosting --project father-collins` (~5s, atomic rollback & preview channels) | `gcloud run deploy ... --project=father-collins` (~45s via Cloud Build; pure `gcloud`, no Firebase CLI login) | `gcloud storage rsync` + CDN invalidation + separate LB IaC |
| **APIs required on `father-collins`** | 2 APIs (`firebase.googleapis.com`, `firebasehosting.googleapis.com`) | 3 APIs (`run.googleapis.com`, `artifactregistry.googleapis.com`, `cloudbuild.googleapis.com`) | 1 new API (`compute.googleapis.com`) + complex LB networking stack |

## Recommendation

**Recommended: Option A — Firebase Hosting attached to GCP project `father-collins`.**
It is $0.00/month at personal-tribute traffic, serves from a global CDN with zero cold starts, requires zero container or OS maintenance over a 20-year horizon, provides free custom-domain HTTPS, and deploys directly into your `father-collins` Google Cloud project in seconds with built-in rollback.

**Runner-up: Option B — Cloud Run static container (`us-east1`).**
Choose Option B only if you strongly prefer keeping 100% of deployment inside `gcloud` without a one-time `firebase login` step. It is also ~$0.00/month within the free tier, with occasional cold starts and a tiny container image to maintain.

**Not recommended: Option C (Cloud Storage + Global HTTPS Load Balancer).**
Costs ~$219/year minimum before a single visitor arrives, with no benefit over Firebase Hosting for a static tribute site.
