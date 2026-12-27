import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { parseMonographData, parseSiteOrigin } from './schema.mjs';
import { renderMonograph } from './render-monograph.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const DATA_DIR = path.join(ROOT, 'data');
const ASSETS_DIR = path.join(ROOT, 'assets');
const SRC_STYLES = path.join(ROOT, 'src', 'styles.css');
const DIST_DIR = path.join(ROOT, 'dist');
const DIST_TMP = path.join(ROOT, 'dist.tmp');
const DIST_OLD = path.join(ROOT, 'dist.old');

const FONT_FILES = [
  { pkg: '@fontsource/eb-garamond', file: 'eb-garamond-latin-400-normal.woff2', family: 'EB Garamond', weight: 400, style: 'normal' },
  { pkg: '@fontsource/eb-garamond', file: 'eb-garamond-latin-400-italic.woff2', family: 'EB Garamond', weight: 400, style: 'italic' },
  { pkg: '@fontsource/eb-garamond', file: 'eb-garamond-latin-500-normal.woff2', family: 'EB Garamond', weight: 500, style: 'normal' },
  { pkg: '@fontsource/eb-garamond', file: 'eb-garamond-latin-600-normal.woff2', family: 'EB Garamond', weight: 600, style: 'normal' },
  { pkg: '@fontsource/inter', file: 'inter-latin-400-normal.woff2', family: 'Inter', weight: 400, style: 'normal' },
  { pkg: '@fontsource/inter', file: 'inter-latin-500-normal.woff2', family: 'Inter', weight: 500, style: 'normal' },
  { pkg: '@fontsource/inter', file: 'inter-latin-600-normal.woff2', family: 'Inter', weight: 600, style: 'normal' },
];

async function pathExists(target) {
  try {
    await fs.access(target);
    return true;
  } catch {
    return false;
  }
}

async function resolveChromeExecutable() {
  const candidates = [
    process.env.CHROME_PATH,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
  ].filter(Boolean);
  for (const candidate of candidates) {
    if (await pathExists(candidate)) return candidate;
  }
  return undefined;
}

async function renderOgPng(ogSvg, fontsDir, outputPath) {
  const fontRules = [];
  for (const font of FONT_FILES) {
    const bytes = await fs.readFile(path.join(fontsDir, font.file));
    const b64 = bytes.toString('base64');
    fontRules.push(
      `@font-face { font-family: '${font.family}'; font-style: ${font.style}; font-weight: ${font.weight}; src: url('data:font/woff2;base64,${b64}') format('woff2'); }`
    );
  }

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <style>
    ${fontRules.join('\n    ')}
    html, body { margin: 0; padding: 0; width: 1200px; height: 630px; overflow: hidden; background: #fbf8f2; }
    svg { display: block; width: 1200px; height: 630px; }
  </style>
</head>
<body>${ogSvg}</body>
</html>`;

  const executablePath = await resolveChromeExecutable();
  const browser = await chromium.launch({
    ...(executablePath ? { executablePath } : {}),
    headless: true,
  });
  try {
    const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
    await page.setContent(html, { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: outputPath, type: 'png' });
  } finally {
    await browser.close();
  }
}

async function replaceDirectory(tmpDir, targetDir, backupDir) {
  await fs.rm(backupDir, { recursive: true, force: true });
  const targetExists = await pathExists(targetDir);
  if (targetExists) {
    await fs.rename(targetDir, backupDir);
  }
  try {
    await fs.rename(tmpDir, targetDir);
  } catch (err) {
    if (targetExists && (await pathExists(backupDir))) {
      await fs.rename(backupDir, targetDir);
    }
    throw err;
  }
  await fs.rm(backupDir, { recursive: true, force: true });
}

async function main() {
  const siteOrigin = parseSiteOrigin(process.env.SITE_URL);

  const [biography, paulineWorks, familyAndParish] = await Promise.all([
    fs.readFile(path.join(DATA_DIR, 'biography.json'), 'utf8').then(JSON.parse),
    fs.readFile(path.join(DATA_DIR, 'pauline-works.json'), 'utf8').then(JSON.parse),
    fs.readFile(path.join(DATA_DIR, 'family-and-parish.json'), 'utf8').then(JSON.parse),
  ]);

  const model = parseMonographData({ biography, paulineWorks, familyAndParish });
  const rendered = renderMonograph(model, {
    siteOrigin,
    noIndex: process.env.NO_INDEX === 'true',
  });

  await fs.rm(DIST_TMP, { recursive: true, force: true });
  const tmpFontsDir = path.join(DIST_TMP, 'fonts');
  await fs.mkdir(tmpFontsDir, { recursive: true });

  await Promise.all(
    FONT_FILES.map((font) =>
      fs.copyFile(
        path.join(ROOT, 'node_modules', font.pkg, 'files', font.file),
        path.join(tmpFontsDir, font.file)
      )
    )
  );

  await fs.copyFile(SRC_STYLES, path.join(DIST_TMP, 'styles.css'));

  if (await pathExists(ASSETS_DIR)) {
    await fs.cp(ASSETS_DIR, path.join(DIST_TMP, 'assets'), { recursive: true });
  }

  await Promise.all([
    fs.writeFile(path.join(DIST_TMP, 'index.html'), rendered.indexHtml, 'utf8'),
    fs.writeFile(path.join(DIST_TMP, '404.html'), rendered.notFoundHtml, 'utf8'),
    fs.writeFile(path.join(DIST_TMP, 'og-card.svg'), rendered.ogSvg, 'utf8'),
    fs.writeFile(path.join(DIST_TMP, 'robots.txt'), rendered.robotsTxt, 'utf8'),
    fs.writeFile(path.join(DIST_TMP, 'sitemap.xml'), rendered.sitemapXml, 'utf8'),
  ]);

  await renderOgPng(rendered.ogSvg, tmpFontsDir, path.join(DIST_TMP, 'og-card.png'));
  await replaceDirectory(DIST_TMP, DIST_DIR, DIST_OLD);

  const workCount = model.paulineWorks.pillars.reduce((sum, p) => sum + p.works.length, 0);
  console.log(
    JSON.stringify(
      {
        status: 'ok',
        siteOrigin,
        outputDir: DIST_DIR,
        works: workCount,
        fonts: FONT_FILES.length,
        hasPortrait: rendered.indexHtml.includes('class="masthead-portrait"'),
        hasFamilyPortrait: Boolean(model.family.portrait),
        memoriesCount: model.family.memories.length,
      },
      null,
      2
    )
  );
}

main().catch(async (err) => {
  await fs.rm(DIST_TMP, { recursive: true, force: true }).catch(() => {});
  console.error(err);
  process.exit(1);
});
