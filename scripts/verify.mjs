import http from 'node:http';
import net from 'node:net';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { chromium } from 'playwright-core';
import { HtmlValidate } from 'html-validate';
import lighthouse from 'lighthouse';

const require = createRequire(import.meta.url);
const axeSource = await fs.readFile(require.resolve('axe-core/axe.min.js'), 'utf8');

const ROOT = path.resolve(import.meta.dirname, '..');
const DIST = path.join(ROOT, 'dist');
const OUT_DIR = path.join(ROOT, 'verification');
await fs.mkdir(OUT_DIR, { recursive: true });

const argUrlIdx = process.argv.indexOf('--url');
const externalUrl = argUrlIdx !== -1 ? process.argv[argUrlIdx + 1] : null;
const skipLinks = process.argv.includes('--skip-links');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
};

async function getFreePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
    s.on('error', reject);
  });
}

async function resolveChromeExecutable() {
  const candidates = [
    process.env.CHROME_PATH,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
  ].filter(Boolean);
  for (const candidate of candidates) {
    try {
      await fs.access(candidate);
      return candidate;
    } catch {}
  }
  return undefined;
}

async function fetchWithTimeout(url, opts = {}, timeoutMs = 15000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...opts, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

let cachedLocRwoIds = null;

async function getLocAuthorityIds(locJsonUrl) {
  if (cachedLocRwoIds) return cachedLocRwoIds;
  const res = await fetchWithTimeout(locJsonUrl, {
    headers: { 'User-Agent': 'FatherCollinsVerifier/1.0' },
  });
  if (!res.ok) return new Set();
  const nodes = await res.json();
  const ids = new Set();
  for (const node of nodes) {
    if (typeof node['@id'] === 'string') ids.add(node['@id'].replace(/^http:/, 'https:').replace(/\/+$/, ''));
    const rwo = node['http://www.loc.gov/mads/rdf/v1#identifiesRWO'];
    if (Array.isArray(rwo)) {
      for (const ref of rwo) {
        if (typeof ref['@id'] === 'string') {
          ids.add(ref['@id'].replace(/^http:/, 'https:').replace(/\/+$/, ''));
        }
      }
    }
  }
  cachedLocRwoIds = ids;
  return ids;
}

async function verifyExternalLink(url, locAuthorityUrl) {
  try {
    const res = await fetchWithTimeout(url, {
      redirect: 'follow',
      headers: { 'User-Agent': 'FatherCollinsVerifier/1.0' },
    });
    if (res.ok) {
      return { url, ok: true, status: res.status, method: 'direct' };
    }
    if (url.startsWith('https://doi.org/')) {
      const doi = url.slice('https://doi.org/'.length);
      const handleRes = await fetchWithTimeout(`https://doi.org/api/handles/${doi}`, {
        headers: { 'User-Agent': 'FatherCollinsVerifier/1.0' },
      });
      const handleJson = handleRes.ok ? await handleRes.json() : null;
      const ok = handleRes.ok && handleJson?.responseCode === 1;
      return { url, ok, status: handleRes.status, method: 'doi-handle-api' };
    }
    if (locAuthorityUrl && /^https:\/\/(id\.loc\.gov|viaf\.org|isni\.org)\//.test(url)) {
      const ids = await getLocAuthorityIds(`${locAuthorityUrl}.json`);
      const normalized = url.replace(/^http:/, 'https:').replace(/\/+$/, '');
      const ok = ids.has(normalized);
      return { url, ok, status: ok ? 200 : res.status, method: 'lcnaf-json-ld' };
    }
    return { url, ok: false, status: res.status, method: 'direct' };
  } catch (err) {
    return { url, ok: false, status: 0, error: String(err), method: 'direct' };
  }
}

let server = null;
let browser = null;
let targetUrl = externalUrl;

if (!targetUrl) {
  const distPrefix = DIST.endsWith(path.sep) ? DIST : `${DIST}${path.sep}`;
  server = http.createServer(async (req, res) => {
    try {
      const reqPath = new URL(req.url, 'http://127.0.0.1').pathname;
      const safePath = path.normalize(reqPath).replace(/^(\.\.[/\\])+/, '');
      const filePath = path.join(DIST, safePath === '/' ? 'index.html' : safePath);
      if (filePath !== DIST && !filePath.startsWith(distPrefix)) {
        res.writeHead(403);
        return res.end('Forbidden');
      }
      const stat = await fs.stat(filePath);
      const target = stat.isDirectory() ? path.join(filePath, 'index.html') : filePath;
      const ext = path.extname(target);
      const body = await fs.readFile(target);
      const isStaticAsset = reqPath.startsWith('/fonts/') || reqPath.startsWith('/assets/');
      res.writeHead(200, {
        'Content-Type': MIME[ext] || 'application/octet-stream',
        'Strict-Transport-Security': 'max-age=31536000; includeSubDomains; preload',
        'Content-Security-Policy': "default-src 'self'; img-src 'self' data: https://www.learn25.com/wp-content/uploads/2012/03/CollinsR-250.jpg; style-src 'self'; font-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'",
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'strict-origin-when-cross-origin',
        'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
        'Cache-Control': isStaticAsset ? 'public, max-age=31536000, immutable' : 'public, max-age=3600',
      });
      res.end(body);
    } catch {
      try {
        const body = await fs.readFile(path.join(DIST, '404.html'));
        res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(body);
      } catch {
        res.writeHead(404);
        res.end('Not found');
      }
    }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  targetUrl = `http://127.0.0.1:${server.address().port}/`;
}

const results = {
  targetUrl,
  timestamp: new Date().toISOString(),
  http: null,
  htmlValidation: null,
  structuredData: null,
  openGraph: null,
  links: null,
  browser: null,
  lighthouse: null,
  print: null,
  passed: false,
};

try {
  const res = await fetchWithTimeout(targetUrl, { headers: { 'User-Agent': 'FatherCollinsVerifier/1.0' } });
  const html = await res.text();
  results.http = {
    status: res.status,
    contentType: res.headers.get('content-type'),
    cacheControl: res.headers.get('cache-control'),
    xContentTypeOptions: res.headers.get('x-content-type-options'),
    referrerPolicy: res.headers.get('referrer-policy'),
    strictTransportSecurity: res.headers.get('strict-transport-security'),
    contentSecurityPolicy: res.headers.get('content-security-policy'),
    bytes: Buffer.byteLength(html, 'utf8'),
  };

  const htmlvalidate = new HtmlValidate({
    extends: ['html-validate:recommended'],
  });
  const htmlReport = await htmlvalidate.validateString(html);
  results.htmlValidation = {
    valid: htmlReport.valid,
    errorCount: htmlReport.errorCount,
    warningCount: htmlReport.warningCount,
    messages: htmlReport.results.flatMap((r) => r.messages).slice(0, 15),
  };

  const jsonLdMatches = [...html.matchAll(/<script[^>]+type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)];
  const parsedGraphs = jsonLdMatches.map((m) => JSON.parse(m[1]));
  const graphNodes = parsedGraphs.flatMap((g) => (Array.isArray(g['@graph']) ? g['@graph'] : [g]));
  const types = graphNodes.map((n) => n['@type']).flat();
  results.structuredData = {
    blockCount: parsedGraphs.length,
    nodeCount: graphNodes.length,
    hasPerson: types.includes('Person'),
    hasWebSite: types.includes('WebSite'),
    bookCount: types.filter((t) => t === 'Book').length,
    scholarlyArticleCount: types.filter((t) => t === 'ScholarlyArticle').length,
    valid: parsedGraphs.length > 0 && types.includes('Person') && types.includes('WebSite'),
  };

  const debugPort = await getFreePort();
  const executablePath = await resolveChromeExecutable();
  browser = await chromium.launch({
    ...(executablePath ? { executablePath } : {}),
    headless: true,
    args: [`--remote-debugging-port=${debugPort}`],
  });

  const consoleErrors = [];
  const pageErrors = [];
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(m.text());
  });
  page.on('pageerror', (e) => pageErrors.push(String(e)));

  await page.goto(targetUrl, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  results.portraitLoaded = await page.evaluate(() => {
    const image = document.querySelector('.masthead-portrait img');
    return Boolean(image?.complete && image.naturalWidth > 0);
  });

  const pageMeta = await page.evaluate(() => {
    const getMeta = (prop) =>
      document.querySelector(`meta[property="${prop}"]`)?.getAttribute('content') ||
      document.querySelector(`meta[name="${prop}"]`)?.getAttribute('content') ||
      null;
    const links = [...document.querySelectorAll('a[href]')].map((a) => a.getAttribute('href'));
    const ids = new Set([...document.querySelectorAll('[id]')].map((el) => el.id));
    const scriptTags = [...document.querySelectorAll('script')].filter(
      (s) => s.getAttribute('type') !== 'application/ld+json'
    ).length;
    const fonts = [...document.fonts].filter((f) => f.status === 'loaded').map((f) => `${f.family} ${f.weight}`);
    return {
      ogTitle: getMeta('og:title'),
      ogDescription: getMeta('og:description'),
      ogImage: getMeta('og:image'),
      ogType: getMeta('og:type'),
      canonical: document.querySelector('link[rel="canonical"]')?.getAttribute('href') || null,
      clientScripts: scriptTags,
      loadedFonts: [...new Set(fonts)],
      internalAnchors: links.filter((h) => h.startsWith('#')).map((h) => ({ href: h, exists: ids.has(h.slice(1)) })),
      externalLinks: [...new Set(links.filter((h) => /^https?:\/\//.test(h)))],
    };
  });

  const ogImageProbeUrl = pageMeta.ogImage
    ? externalUrl
      ? pageMeta.ogImage
      : new URL(new URL(pageMeta.ogImage).pathname, targetUrl).href
    : null;
  const ogImageRes = ogImageProbeUrl ? await fetchWithTimeout(ogImageProbeUrl) : null;
  results.openGraph = {
    title: pageMeta.ogTitle,
    description: pageMeta.ogDescription,
    image: pageMeta.ogImage,
    imageStatus: ogImageRes?.status ?? 0,
    imageContentType: ogImageRes?.headers.get('content-type') ?? null,
    canonical: pageMeta.canonical,
    valid: Boolean(pageMeta.ogTitle && pageMeta.ogDescription && pageMeta.ogImage && ogImageRes?.ok),
  };

  if (!skipLinks) {
    const locAuthorityUrl = pageMeta.externalLinks.find((u) => u.startsWith('https://id.loc.gov/authorities/names/'));
    const extResults = [];
    for (const u of pageMeta.externalLinks) {
      extResults.push(await verifyExternalLink(u, locAuthorityUrl));
    }
    const brokenAnchors = pageMeta.internalAnchors.filter((a) => !a.exists);
    const brokenExternal = extResults.filter((r) => !r.ok);
    results.links = {
      internalChecked: pageMeta.internalAnchors.length,
      externalChecked: extResults.length,
      brokenInternal: brokenAnchors,
      brokenExternal,
      allOk: brokenAnchors.length === 0 && brokenExternal.length === 0,
      details: extResults,
    };
  }

  await page.screenshot({ path: path.join(OUT_DIR, 'desktop-fold.png'), fullPage: false });
  await page.screenshot({ path: path.join(OUT_DIR, 'desktop-full.png'), fullPage: true });

  const clippedFn = () => {
    const issues = [];
    for (const el of document.querySelectorAll('h1, h2, h3, p, a, td, th, figcaption, li, article')) {
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      if (rect.right > window.innerWidth + 1) {
        issues.push({ tag: el.tagName, text: el.textContent.trim().slice(0, 40), right: Math.round(rect.right) });
      }
    }
    return issues;
  };

  async function runAxeAtViewport(viewport) {
    const axeCtx = await browser.newContext({ viewport, bypassCSP: true });
    try {
      const axePage = await axeCtx.newPage();
      await axePage.goto(targetUrl, { waitUntil: 'networkidle' });
      await axePage.evaluate(() => document.fonts.ready);
      await axePage.addScriptTag({ content: axeSource });
      const audit = await axePage.evaluate(async () => {
        const axe = await window.axe.run(document, {
          runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa'] },
        });
        return {
          overflowX: document.documentElement.scrollWidth > window.innerWidth,
          scrollWidth: document.documentElement.scrollWidth,
          innerWidth: window.innerWidth,
          scrollHeight: document.documentElement.scrollHeight,
          violations: axe.violations.map((v) => ({
            id: v.id,
            impact: v.impact,
            nodes: v.nodes.length,
            sample: v.nodes[0]?.failureSummary,
          })),
        };
      });
      audit.clippedElements = await axePage.evaluate(clippedFn);
      return audit;
    } finally {
      await axeCtx.close();
    }
  }

  const desktopAxe = await runAxeAtViewport({ width: 1440, height: 900 });

  const pdfPath = path.join(OUT_DIR, 'father-collins-keepsake.pdf');
  await page.pdf({ path: pdfPath, format: 'Letter', printBackground: true });
  await page.emulateMedia({ media: 'print' });
  await page.setViewportSize({ width: 816, height: 1056 });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await page.screenshot({ path: path.join(OUT_DIR, 'print-preview.png'), fullPage: false });

  const pdfStat = await fs.stat(pdfPath);
  const pdfHead = (await fs.readFile(pdfPath)).subarray(0, 5).toString('ascii');
  results.print = {
    pdfPath,
    pdfSizeKb: Math.round(pdfStat.size / 1024),
    validPdfHeader: pdfHead === '%PDF-',
  };

  await page.emulateMedia({ media: 'screen' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await page.screenshot({ path: path.join(OUT_DIR, 'mobile-fold.png'), fullPage: false });
  const mobileAxe = await runAxeAtViewport({ width: 390, height: 844 });

  results.browser = {
    clientScripts: pageMeta.clientScripts,
    loadedFonts: pageMeta.loadedFonts,
    consoleErrors,
    pageErrors,
    desktop: desktopAxe,
    mobile: mobileAxe,
  };

  const lhResult = await lighthouse(targetUrl, {
    port: debugPort,
    output: 'json',
    onlyCategories: ['performance', 'accessibility', 'best-practices', 'seo'],
    logLevel: 'error',
  });
  const cats = lhResult.lhr.categories;
  results.lighthouse = {
    performance: Math.round(cats.performance.score * 100),
    accessibility: Math.round(cats.accessibility.score * 100),
    bestPractices: Math.round(cats['best-practices'].score * 100),
    seo: Math.round(cats.seo.score * 100),
    all95Plus:
      cats.performance.score >= 0.95 &&
      cats.accessibility.score >= 0.95 &&
      cats['best-practices'].score >= 0.95 &&
      cats.seo.score >= 0.95,
  };

  await ctx.close();

  results.passed =
    results.http.status === 200 &&
    results.portraitLoaded &&
    results.htmlValidation.valid &&
    results.structuredData.valid &&
    results.openGraph.valid &&
    results.print.validPdfHeader &&
    (skipLinks || results.links.allOk) &&
    consoleErrors.length === 0 &&
    pageErrors.length === 0 &&
    desktopAxe.violations.length === 0 &&
    mobileAxe.violations.length === 0 &&
    !desktopAxe.overflowX &&
    !mobileAxe.overflowX &&
    desktopAxe.clippedElements.length === 0 &&
    mobileAxe.clippedElements.length === 0 &&
    results.lighthouse.all95Plus;

  await fs.writeFile(path.join(OUT_DIR, 'verify-report.json'), JSON.stringify(results, null, 2));
  console.log(JSON.stringify(results, null, 2));
} finally {
  if (browser) await browser.close();
  if (server) server.close();
}

process.exit(results.passed ? 0 : 1);
