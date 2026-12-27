# Rev. Raymond F. Collins, Doctor of Sacred Theology

Static monograph and Pauline bibliography honoring Rev. Raymond F. Collins, Doctor of Sacred Theology. Built from validated JSON data with self-hosted fonts, zero client JavaScript, and a print-ready keepsake stylesheet.

## Layout

- `data/biography.json`: biographical details, authority records, vocation narrative, chronological vita, and honors.
- `data/pauline-works.json`: Pauline corpus pillars, bibliography entries, reading paths, and peer reviews.
- `data/family-and-parish.json`: optional family portrait and memories from family, parishioners, and students.
- `src/schema.mjs`: validates all JSON files at build time and normalizes optional fields.
- `src/structured-data.mjs`: builds the schema.org JSON-LD graph (`WebSite`, `Person`, `Book`, `ScholarlyArticle`).
- `src/render-monograph.mjs`: renders `index.html`, `404.html`, `og-card.svg`, `robots.txt`, and `sitemap.xml`.
- `src/styles.css`: self-hosted font declarations, Louvain Monograph layout, responsive rules, and Letter print stylesheet.
- `src/build.mjs`: builds `dist/` atomically and renders `og-card.png` (1200x630).
- `nginx.conf`, `Dockerfile`, `scripts/deploy.sh`: Cloud Run static nginx container and idempotent deploy script.

## Editing content

Update `data/biography.json` or `data/pauline-works.json`, then run `npm run build`. The schema validator checks required fields, dates, and URLs and exits with a clear error if an entry is malformed.

### Adding a portrait

1. Save the image under `assets/`, for example `assets/fr-collins-portrait.jpg`.
2. Update `data/family-and-parish.json`:

```json
{
  "schemaVersion": "1.0",
  "portrait": {
    "src": "assets/fr-collins-portrait.jpg",
    "alt": "Rev. Raymond F. Collins smiling in his study",
    "caption": "Fr. Ray Collins in Providence, Rhode Island.",
    "credit": "Family photograph"
  },
  "memories": []
}
```

When `portrait` is `null`, the site displays a Biographical Dossier card and Authority Records in Section I with no placeholder box.

### Adding family, parish, or student memories

Add entries to the `memories` array in `data/family-and-parish.json`:

```json
{
  "schemaVersion": "1.0",
  "portrait": null,
  "memories": [
    {
      "contributor": "Jane Doe",
      "relationship": "Former student, KU Leuven",
      "date": "2026-12-24",
      "text": "Fr. Collins brought 1 Thessalonians alive in every seminar."
    }
  ]
}
```

Section VII and its top navigation link appear automatically when `memories` has at least one item and stay omitted when `memories` is empty.

## Building and verifying

```bash
npm run build
npm run verify
```

Set `SITE_URL` if deploying under a custom domain so canonical tags, OpenGraph tags, `robots.txt`, and `sitemap.xml` match:

```bash
SITE_URL=https://your-domain.example npm run build
```

To inspect the built site locally:

```bash
python3 -m http.server 8080 --directory dist
```

## Deploying

### Netlify

Netlify builds every push or merge to `main` in `bfay1/father-collins` and publishes successful builds to [father-collins.netlify.app](https://father-collins.netlify.app/). This applies to all contributors with permission to update `main`. Pull requests can have separate previews. Previews from outside the team require approval.

Check the [Netlify deploy history](https://app.netlify.com/projects/father-collins/deploys) for the published commit and build logs.

`netlify.toml` installs the Chromium shell for the social image, builds with Node 24, and publishes only `dist/`. Canonical links, the sitemap, and social images use Netlify’s production `URL` unless you override `SITE_URL`. The site asks search engines not to index it.

### Manual Cloud Run deployment

Preview the exact Google Cloud commands without making changes:

```bash
./scripts/deploy.sh --dry-run
```

Deploy to Cloud Run in project `father-collins` (`us-east1`):

```bash
npm run deploy
```

The script checks the active `gcloud` account, auto-detects the Cloud Run `SITE_URL` (`https://father-collins-169053515359.us-east1.run.app` unless `SITE_URL` is set), runs `npm run build`, enables only missing APIs (`run.googleapis.com`, `artifactregistry.googleapis.com`), creates the `site` Artifact Registry repository if absent, builds the `linux/amd64` container locally with Docker, pushes it to Artifact Registry using an isolated temporary Docker auth directory, and deploys to Cloud Run with `--project=father-collins`.

## Monthly cost

Estimated cost on GCP project `father-collins` at personal tribute traffic is **$0.00/month** inside Google Cloud free tiers:

| Service | Free allowance | Expected usage | Monthly cost |
|---|---|---|---|
| Cloud Run (`us-east1`, 128 MiB, 1 vCPU, min 0) | 2,000,000 requests, 180,000 vCPU-s, 360,000 GiB-s | Static HTML/CSS/fonts, scale-to-zero | $0.00 |
| Artifact Registry (`site` repo) | 0.5 GB storage | ~20 MB Alpine nginx image | $0.00 |
