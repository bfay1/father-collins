import { buildStructuredData } from './structured-data.mjs';

const FAVICON_DATA_URI =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='3' fill='%237b1e2b'/%3E%3Crect x='2' y='2' width='28' height='28' rx='2' fill='none' stroke='%23d9d0c1' stroke-opacity='0.55' stroke-width='1'/%3E%3Ctext x='16' y='21.5' text-anchor='middle' font-family='Georgia,serif' font-size='14.5' font-weight='600' fill='%23fbf8f2'%3ERC%3C/text%3E%3C/svg%3E";

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

function escHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function escXml(value) {
  return escHtml(value);
}

function safeJsonLd(data) {
  return JSON.stringify(data, null, 2).replaceAll('<', '\\u003c');
}

function formatIsoDate(iso) {
  const [year, month, day] = iso.split('-').map(Number);
  return `${MONTH_NAMES[month - 1]} ${day}, ${year}`;
}

function renderTimeRange(yearText) {
  const singleYear = /^\d{4}$/.test(yearText);
  if (singleYear) {
    return `<time datetime="${escHtml(yearText)}">${escHtml(yearText)}</time>`;
  }
  return escHtml(yearText);
}

function collectPrimarySources(timeline) {
  const seen = new Set();
  const sources = [];
  for (const item of timeline) {
    for (const src of item.sources) {
      if (seen.has(src.url)) continue;
      seen.add(src.url);
      sources.push(src);
    }
  }
  return sources;
}

function renderSectionOneAside(model, totalWorks) {
  const { subject } = model.biography;
  const authoritiesList = subject.authorities
    .map(
      (a) =>
        `<li><a href="${escHtml(a.url)}" target="_blank" rel="noopener noreferrer">${escHtml(a.label)}</a></li>`
    )
    .join('\n              ');

  if (model.family.portrait) {
    const { src, alt, caption, credit } = model.family.portrait;
    return `
          <aside class="mono-margin" aria-label="Portrait and authority records">
            <figure class="mono-portrait">
              <img src="${escHtml(src)}" alt="${escHtml(alt)}" loading="eager" decoding="async">
              <figcaption>
                ${escHtml(caption)}${credit ? `<span class="mono-portrait__credit">${escHtml(credit)}</span>` : ''}
              </figcaption>
            </figure>
            <h3>Authority Records</h3>
            <ul class="mono-aside-list">
              ${authoritiesList}
            </ul>
          </aside>`;
  }

  return `
          <aside class="mono-margin" aria-label="Biographical dossier and authority records">
            <div class="mono-edition-card">
              <p class="mono-edition-card__monogram" aria-hidden="true">R · F · C</p>
              <h3>Biographical Dossier</h3>
              <dl class="mono-dossier">
                <div class="mono-dossier__row">
                  <dt>Full Name</dt>
                  <dd>${escHtml(subject.fullName)}</dd>
                </div>
                <div class="mono-dossier__row">
                  <dt>Born</dt>
                  <dd><time datetime="${escHtml(subject.birthDate)}">${escHtml(formatIsoDate(subject.birthDate))}</time>, ${escHtml(subject.birthPlace)}</dd>
                </div>
                <div class="mono-dossier__row">
                  <dt>Diocese</dt>
                  <dd>${escHtml(subject.diocese)}</dd>
                </div>
                <div class="mono-dossier__row">
                  <dt>Ordained</dt>
                  <dd><time datetime="${escHtml(subject.ordinationYear)}">${escHtml(subject.ordinationYear)}</time></dd>
                </div>
                <div class="mono-dossier__row">
                  <dt>Doctorate</dt>
                  <dd>Doctor of Sacred Theology, KU Leuven (<time datetime="1962">1962</time>)</dd>
                </div>
                <div class="mono-dossier__row">
                  <dt>Selected Corpus</dt>
                  <dd>${escHtml(totalWorks)} major works cataloged here; approximately 20 books authored or edited and 200+ articles</dd>
                </div>
              </dl>
            </div>
            <h3>Authority Records</h3>
            <ul class="mono-aside-list">
              ${authoritiesList}
            </ul>
          </aside>`;
}

function renderCitationSups(citationIds, refById) {
  return citationIds
    .map((id) => {
      const ref = refById.get(id);
      return `<sup class="mono-cite"><a href="#ref-${ref.number}" aria-label="Source ${ref.number}">[${ref.number}]</a></sup>`;
    })
    .join('');
}

function renderSourcesSection(references, criticalReception) {
  const refItems = references
    .map(
      (ref) => `
          <li id="ref-${ref.number}" class="mono-ref-item">
            <span class="mono-ref-num">[${ref.number}]</span>
            <div class="mono-ref-body">
              <div class="mono-ref-citation">${escHtml(ref.citation)}</div>
              <p class="mono-ref-note">${escHtml(ref.note)}${
                ref.url
                  ? ` <a class="mono-work-link" href="${escHtml(ref.url)}" target="_blank" rel="noopener noreferrer">${escHtml(ref.urlLabel || ref.url)}</a>`
                  : ''
              }</p>
            </div>
          </li>`
    )
    .join('');

  const reviewOffset = references.length;
  const reviewItems = criticalReception
    .map(
      (r, idx) => `
          <li id="ref-${reviewOffset + idx + 1}" class="mono-ref-item">
            <span class="mono-ref-num">[${reviewOffset + idx + 1}]</span>
            <div class="mono-ref-body">
              <div class="mono-ref-citation">${escHtml(r.reviewer)}, review of <em>${escHtml(r.workReviewed)}</em> by Raymond F. Collins, <em>${escHtml(r.journal)}</em> (<time datetime="${escHtml(r.year)}">${escHtml(r.year)}</time>)${r.bibliographicDetail ? `, ${escHtml(r.bibliographicDetail)}` : ''}.</div>
              <p class="mono-ref-note"><a class="mono-work-link" href="${escHtml(r.url)}" target="_blank" rel="noopener noreferrer">${escHtml(r.url.replace(/^https?:\/\//, ''))}</a></p>
            </div>
          </li>`
    )
    .join('');

  return `
      <section class="mono-section" id="sources" aria-labelledby="heading-sources">
        <span class="mono-section-num">Section VI</span>
        <h2 class="mono-h2" id="heading-sources">Sources &amp; References</h2>
        <p class="mono-thesis">The sources below include institutional records, scholarly publications, book and journal records, and attributed personal recollections. Individual book records are also linked in the bibliography.</p>
        <h3 class="mono-subhead">Primary, Authority &amp; Institutional Sources</h3>
        <ol class="mono-ref-list">${refItems}
        </ol>
        <h3 class="mono-subhead">Selected Scholarly Book Reviews</h3>
        <ol class="mono-ref-list" start="${reviewOffset + 1}">${reviewItems}
        </ol>
      </section>`;
}

function renderMemoriesSection(memories) {
  if (memories.length === 0) return '';
  const cards = memories
    .map((m) => {
      const dateMarkup = m.date
        ? ` · ${/^\d{4}-\d{2}-\d{2}$/.test(m.date) ? `<time datetime="${escHtml(m.date)}">${escHtml(formatIsoDate(m.date))}</time>` : escHtml(m.date)}`
        : '';
      return `
          <article class="mono-memory-card">
            <h3>${escHtml(m.contributor)}</h3>
            <p class="mono-memory-meta">${escHtml(m.relationship)}${dateMarkup}</p>
            <blockquote class="mono-memory-quote">
              <p>${escHtml(m.text)}</p>
            </blockquote>
          </article>`;
    })
    .join('');

  return `
      <section class="mono-section" id="memories" aria-labelledby="heading-memories">
        <span class="mono-section-num">Section VII</span>
        <h2 class="mono-h2" id="heading-memories">Memories from Family, Parishioners &amp; Students</h2>
        <div class="mono-memories">${cards}
        </div>
      </section>`;
}

function renderOgSvg(model) {
  const { subject } = model.biography;
  const birthFormatted = formatIsoDate(subject.birthDate);

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630" role="img" aria-labelledby="og-title og-desc">
  <title id="og-title">${escXml(subject.displayName)}</title>
  <desc id="og-desc">${escXml(subject.tagline)}</desc>
  <rect width="1200" height="630" fill="#fbf8f2"/>
  <rect x="34" y="34" width="1132" height="562" fill="none" stroke="#d9d0c1" stroke-width="1.5"/>
  <line x1="72" y1="78" x2="1128" y2="78" stroke="#1c1917" stroke-width="3"/>
  <line x1="72" y1="84" x2="1128" y2="84" stroke="#1c1917" stroke-width="1"/>
  <text x="72" y="134" font-family="'Inter', system-ui, -apple-system, sans-serif" font-size="16" font-weight="600" letter-spacing="3" fill="#7b1e2b">LIVING TRIBUTE &amp; SCHOLARLY BIBLIOGRAPHY · DIOCESE OF PROVIDENCE</text>
  <text x="72" y="210" font-family="'EB Garamond', Georgia, 'Times New Roman', serif" font-size="47" font-weight="500" fill="#1c1917">${escXml(subject.displayName)}</text>
  <line x1="72" y1="244" x2="1128" y2="244" stroke="#eae2d4" stroke-width="1"/>
  <text x="72" y="312" font-family="'EB Garamond', Georgia, 'Times New Roman', serif" font-size="34" font-style="italic" fill="#524b45">A Providence priest and</text>
  <text x="72" y="358" font-family="'EB Garamond', Georgia, 'Times New Roman', serif" font-size="34" font-style="italic" fill="#524b45">distinguished scholar of St. Paul.</text>
  <text x="72" y="424" font-family="'Inter', system-ui, -apple-system, sans-serif" font-size="15" font-weight="500" letter-spacing="0.4" fill="#524b45">1 &amp; 2 Thessalonians · 1 &amp; 2 Corinthians · Pastoral Epistles · Pauline Imagery</text>
  <rect x="854" y="268" width="274" height="196" fill="#f4efe4" stroke="#d9d0c1" stroke-width="1.5"/>
  <line x1="854" y1="268" x2="1128" y2="268" stroke="#7b1e2b" stroke-width="3"/>
  <text x="991" y="334" text-anchor="middle" font-family="'EB Garamond', Georgia, 'Times New Roman', serif" font-size="40" font-weight="500" letter-spacing="7" fill="#7b1e2b">R · F · C</text>
  <line x1="904" y1="358" x2="1078" y2="358" stroke="#d9d0c1" stroke-width="1"/>
  <text x="991" y="390" text-anchor="middle" font-family="'Inter', system-ui, sans-serif" font-size="13.5" font-weight="600" letter-spacing="1.5" fill="#524b45">KU LEUVEN · 1962</text>
  <text x="991" y="416" text-anchor="middle" font-family="'Inter', system-ui, sans-serif" font-size="13.5" fill="#524b45">ORDAINED 1959</text>
  <text x="991" y="442" text-anchor="middle" font-family="'Inter', system-ui, sans-serif" font-size="13.5" fill="#524b45">ABOUT 20 BOOKS</text>
  <line x1="72" y1="498" x2="1128" y2="498" stroke="#d9d0c1" stroke-width="1.5"/>
  <text x="72" y="542" font-family="'Inter', system-ui, -apple-system, sans-serif" font-size="17" font-weight="500" fill="#524b45">Born ${escXml(birthFormatted)} · Providence, Rhode Island</text>
  <text x="1128" y="542" text-anchor="end" font-family="'Inter', system-ui, -apple-system, sans-serif" font-size="17" font-weight="500" fill="#524b45">KU Leuven · CUA · Brown University</text>
</svg>
`;
}

function renderNotFoundHtml(model) {
  const { subject } = model.biography;
  const displayTrimmed = subject.displayName.endsWith('.') ? subject.displayName : `${subject.displayName}.`;
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Page Not Found · ${escHtml(subject.displayName)}</title>
  <meta name="robots" content="noindex">
  <meta name="theme-color" content="#fbf8f2">
  <link rel="icon" type="image/svg+xml" href="${FAVICON_DATA_URI}">
  <link rel="stylesheet" href="/styles.css">
</head>
<body>
  <a class="skip-link" href="#main-content">Skip to main content</a>
  <div class="mono-shell mono-shell--compact">
    <header class="mono-masthead">
      <p class="mono-eyebrow">Living Tribute &amp; Scholarly Bibliography · Diocese of Providence</p>
      <h1 class="mono-title">Page Not Found</h1>
      <p class="mono-subtitle">The requested page does not exist in this monograph honoring ${escHtml(displayTrimmed)}</p>
    </header>
    <main id="main-content" tabindex="-1">
      <section class="mono-section">
        <p>Return to the main monograph to read about his life as a Providence parish priest and his scholarly works on St. Paul.</p>
        <p><a class="mono-return-link" href="/">Return to ${escHtml(subject.displayName)}</a></p>
      </section>
    </main>
  </div>
</body>
</html>
`;
}

export function renderMonograph(model, options) {
  const siteOrigin = options.siteOrigin.replace(/\/+$/, '');
  const { biography, paulineWorks, family } = model;
  const { subject, vocationNarrative, timeline, honorsAndLeadership, references } = biography;
  const refById = new Map(references.map((r) => [r.id, r]));

  const lastVerified =
    biography.lastVerified >= paulineWorks.lastVerified
      ? biography.lastVerified
      : paulineWorks.lastVerified;

  const totalWorks = paulineWorks.pillars.reduce((sum, p) => sum + p.works.length, 0);
  const pageTitle = subject.displayName;
  const pageDescription = `${subject.tagline} Living tribute, chronological vita, reading guide, and selected Pauline bibliography covering Louvain, CUA, Brown, and Providence.`;
  const canonicalUrl = `${siteOrigin}/`;
  const ogPngUrl = `${siteOrigin}/og-card.png`;
  const ogSvgUrl = `${siteOrigin}/og-card.svg`;

  const structuredData = buildStructuredData(model, siteOrigin);
  const hasMemories = family.memories.length > 0;

  const navItems = [
    { href: '#vocation', label: 'I. Vocation & Arc' },
    { href: '#pauline-corpus', label: 'II. The Pauline Corpus' },
    { href: '#where-to-start', label: 'III. Where to Start' },
    { href: '#chronological-vita', label: 'IV. Chronological Vita' },
    { href: '#critical-reception', label: 'V. Critical Reception' },
    { href: '#sources', label: 'VI. Sources & References' },
    ...(hasMemories ? [{ href: '#memories', label: 'VII. Family & Parish Memories' }] : []),
  ];

  const navHtml = navItems
    .map((item) => `<a href="${escHtml(item.href)}">${escHtml(item.label)}</a>`)
    .join('\n          ');

  const vocationParagraphsHtml = vocationNarrative.paragraphs
    .map(
      (p, idx) =>
        `<p${idx === 0 ? ' class="mono-lead"' : ''}>${escHtml(p.text)} ${renderCitationSups(p.citationIds, refById)}</p>`
    )
    .join('\n            ');

  const pillarsHtml = paulineWorks.pillars
    .map(
      (pillar) => `
            <article class="mono-pillar" id="pillar-${escHtml(pillar.id)}">
              <span class="mono-pillar__epistle">Part ${escHtml(pillar.order)} · ${escHtml(pillar.epistles)}</span>
              <h3>${escHtml(pillar.title)}</h3>
              <p>${escHtml(pillar.summary)}</p>
              <ul class="mono-work-list">${pillar.works
                .map(
                  (w) => `
                <li class="mono-work-item">
                  <div class="mono-work-title">${escHtml(w.title)}${w.role === 'editor' ? ' (editor)' : ''}${w.year ? ` (<time datetime="${escHtml(w.year)}">${escHtml(w.year)}</time>)` : ''}</div>
                  <div class="mono-work-meta">${escHtml(w.publisher)}${w.series ? ` · ${escHtml(w.series)}` : ''}${w.isbn ? ` · ISBN ${escHtml(w.isbn)}` : ''}${w.editionNote ? ` · ${escHtml(w.editionNote)}` : ''}</div>
                  <p class="mono-work-sig">${escHtml(w.significance)}</p>
                  <a class="mono-work-link" href="${escHtml(w.url)}" target="_blank" rel="noopener noreferrer">${escHtml(w.urlLabel)}</a>
                </li>`
                )
                .join('')}
              </ul>
            </article>`
    )
    .join('');

  const honorsHtml = honorsAndLeadership
    .map(
      (h) => `
              <li>
                <div class="mono-honor-year">${escHtml(h.year)}</div>
                <div class="mono-honor-title"><a href="${escHtml(h.sourceUrl)}" target="_blank" rel="noopener noreferrer">${escHtml(h.title)}</a></div>
                <p class="mono-honor-detail">${escHtml(h.detail)} ${renderCitationSups(h.citationIds, refById)}</p>
                <div class="mono-honor-source">Source: <a href="${escHtml(h.sourceUrl)}" target="_blank" rel="noopener noreferrer">${escHtml(h.sourceLabel)}</a></div>
              </li>`
    )
    .join('');

  const pathsHtml = paulineWorks.readingPaths
    .map(
      (rp) => `
          <article class="mono-path-card">
            <h3>${escHtml(rp.audience)}</h3>
            <p class="mono-path-prompt">${escHtml(rp.prompt)}</p>
            <p><strong>Start with:</strong> ${escHtml(rp.startWith)}</p>
            <p><strong>Next:</strong> ${escHtml(rp.thenRead)}</p>
            <p>${escHtml(rp.why)}</p>
          </article>`
    )
    .join('');

  const vitaRowsHtml = timeline
    .map((t) => {
      const trackLabel = t.track === 'providence-parish' ? 'Providence & Parish' : 'Scholarship & Leadership';
      const inlineSources = t.sources
        .map(
          (s) =>
            `<a href="${escHtml(s.url)}" target="_blank" rel="noopener noreferrer">${escHtml(s.label)}</a>`
        )
        .join(' · ');
      return `
                <tr>
                  <th scope="row">${renderTimeRange(t.year)}</th>
                  <td>
                    <div class="mono-vita__title">${escHtml(t.title)} ${renderCitationSups(t.citationIds, refById)}</div>
                    <div class="mono-vita__meta">${escHtml(t.institution)} · ${escHtml(t.location)} · <span class="mono-track-label">${escHtml(trackLabel)}</span></div>
                    <p class="mono-vita__summary">${escHtml(t.summary)}</p>
                    <div class="mono-vita__sources">Source: ${inlineSources}</div>
                  </td>
                </tr>`;
    })
    .join('');

  const primarySourcesHtml = collectPrimarySources(timeline)
    .map(
      (s) =>
        `<li><a href="${escHtml(s.url)}" target="_blank" rel="noopener noreferrer">${escHtml(s.label)}</a></li>`
    )
    .join('\n              ');

  const reviewsHtml = paulineWorks.criticalReception
    .map(
      (r) => `
          <article class="mono-review">
            <h3 class="mono-review__head">${escHtml(r.reviewer)} on <em>${escHtml(r.workReviewed)}</em></h3>
            <div class="mono-review__journal">${escHtml(r.journal)} (<time datetime="${escHtml(r.year)}">${escHtml(r.year)}</time>)${r.bibliographicDetail ? ` · ${escHtml(r.bibliographicDetail)}` : ''}</div>
            <p class="mono-review__note">${escHtml(r.note)}</p>
            <a class="mono-work-link" href="${escHtml(r.url)}" target="_blank" rel="noopener noreferrer">${escHtml(r.journal)} (${escHtml(r.year)}) DOI Record</a>
          </article>`
    )
    .join('');

  const robotsMeta = options.noIndex
    ? '  <meta name="robots" content="noindex, nofollow, noarchive">\n'
    : '';
  const indexHtml = `<!DOCTYPE html>
<html lang="en">
<head>
${robotsMeta}  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escHtml(pageTitle)}</title>
  <meta name="description" content="${escHtml(pageDescription)}">
  <meta name="theme-color" content="#fbf8f2">
  <link rel="canonical" href="${escHtml(canonicalUrl)}">
  <link rel="icon" type="image/svg+xml" href="${FAVICON_DATA_URI}">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="${escHtml(subject.displayName)}">
  <meta property="og:title" content="${escHtml(pageTitle)}">
  <meta property="og:description" content="${escHtml(pageDescription)}">
  <meta property="og:url" content="${escHtml(canonicalUrl)}">
  <meta property="og:image" content="${escHtml(ogPngUrl)}">
  <meta property="og:image:type" content="image/png">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="${escHtml(subject.displayName)} ${escHtml(subject.tagline)}">
  <meta property="og:image" content="${escHtml(ogSvgUrl)}">
  <meta property="og:image:type" content="image/svg+xml">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${escHtml(pageTitle)}">
  <meta name="twitter:description" content="${escHtml(pageDescription)}">
  <meta name="twitter:image" content="${escHtml(ogPngUrl)}">
  <meta name="twitter:image:alt" content="${escHtml(subject.displayName)} ${escHtml(subject.tagline)}">
  <link rel="preload" href="./fonts/eb-garamond-latin-400-normal.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="preload" href="./fonts/eb-garamond-latin-500-normal.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="stylesheet" href="./styles.css">
  <script type="application/ld+json">
${safeJsonLd(structuredData)}
  </script>
</head>
<body>
  <a class="skip-link" href="#main-content">Skip to main content</a>
  <div class="mono-shell">
    <header class="mono-masthead">
      <div class="masthead-intro">
        <div>
      <p class="mono-eyebrow">Living Tribute &amp; Scholarly Bibliography · Diocese of Providence</p>
      <h1 class="mono-title">${escHtml(subject.displayName)}</h1>
      <p class="mono-subtitle">${escHtml(subject.tagline)}</p>
        </div>
      <figure class="masthead-portrait">
        <img referrerpolicy="no-referrer" src="https://www.learn25.com/wp-content/uploads/2012/03/CollinsR-250.jpg" width="224" height="224" alt="Father Raymond F. Collins smiling in his clerical collar">
      </figure>
      </div>
      <div class="mono-meta-strip">
        <span>Born <time datetime="${escHtml(subject.birthDate)}">${escHtml(formatIsoDate(subject.birthDate))}</time> · ${escHtml(subject.birthPlace)}</span>
        <span>Ordained <time datetime="${escHtml(subject.ordinationYear)}">${escHtml(subject.ordinationYear)}</time> (65th Jubilee, <time datetime="2024">2024</time>)</span>
        <span>KU Leuven · Catholic University of America · Brown University</span>
      </div>
      <nav class="mono-toc" aria-label="Monograph sections">
          ${navHtml}
      </nav>
    </header>

    <main id="main-content" tabindex="-1">
      <section class="mono-section" id="vocation" aria-labelledby="heading-vocation">
        <div class="mono-grid">
          <div class="mono-prose">
            <span class="mono-section-num">Section I</span>
            <h2 class="mono-h2" id="heading-vocation">${escHtml(vocationNarrative.heading)}</h2>
            ${vocationParagraphsHtml}
          </div>${renderSectionOneAside(model, totalWorks)}
        </div>
      </section>

      <section class="mono-section" id="pauline-corpus" aria-labelledby="heading-pauline-corpus">
        <div class="mono-grid">
          <div>
            <span class="mono-section-num">Section II</span>
            <h2 class="mono-h2" id="heading-pauline-corpus">${escHtml(paulineWorks.overview.headline)}</h2>
            <p class="mono-thesis">${escHtml(paulineWorks.overview.thesis)} ${renderCitationSups(['selling-1995', 'biblio-1995', 'litpress'], refById)}</p>${pillarsHtml}
          </div>
          <aside class="mono-margin" aria-label="Honors and leadership">
            <h3>Honors &amp; Leadership</h3>
            <ul class="mono-honors-list">${honorsHtml}
            </ul>
          </aside>
        </div>
      </section>

      <section class="mono-section" id="where-to-start" aria-labelledby="heading-where-to-start">
        <span class="mono-section-num">Section III</span>
        <h2 class="mono-h2" id="heading-where-to-start">Where to Start Reading Fr. Collins on St. Paul</h2>
        <div class="mono-paths">${pathsHtml}
        </div>
      </section>

      <section class="mono-section" id="chronological-vita" aria-labelledby="heading-chronological-vita">
        <div class="mono-grid">
          <div>
            <span class="mono-section-num">Section IV</span>
            <h2 class="mono-h2" id="heading-chronological-vita">Chronological Vita: Parish &amp; Academy</h2>
            <table class="mono-vita">
              <caption class="sr-only">Chronological timeline of ${escHtml(subject.displayName)}</caption>
              <tbody>${vitaRowsHtml}
              </tbody>
            </table>
          </div>
          <aside class="mono-margin" aria-label="Biographical sources and academic homes">
            <h3>Academic &amp; Pastoral Homes</h3>
            <ul class="mono-aside-list">
              <li>Diocese of Providence (ordained <time datetime="1959">1959</time>)</li>
              <li>La Salle Academy, Providence</li>
              <li>American College &amp; KU Leuven, Belgium</li>
              <li>Our Lady of Providence Seminary &amp; URI Catholic Center</li>
              <li>The Catholic University of America, Washington, D.C.</li>
              <li>Brown University, Providence</li>
            </ul>
            <h3>Biographical Sources</h3>
            <ul class="mono-aside-list">
              ${primarySourcesHtml}
            </ul>
          </aside>
        </div>
      </section>

      <section class="mono-section" id="critical-reception" aria-labelledby="heading-critical-reception">
        <span class="mono-section-num">Section V</span>
        <h2 class="mono-h2" id="heading-critical-reception">Selected Scholarly Book Reviews</h2>
        <div class="mono-reviews">${reviewsHtml}
        </div>
      </section>${renderSourcesSection(references, paulineWorks.criticalReception)}${renderMemoriesSection(family.memories)}
    </main>

    <footer class="mono-colophon">
      <span>Compiled from Library of Congress Name Authority (n82085076), Peeters / Louvain Studies, Crossref DOI records, and publisher catalogs.</span>
      <span>Sources reviewed <time datetime="${escHtml(lastVerified)}">${escHtml(formatIsoDate(lastVerified))}</time> · Living Tribute to ${escHtml(subject.displayName)}</span>
    </footer>
  </div>
</body>
</html>
`;

  const robotsTxt = options.noIndex ? 'User-agent: *\nDisallow: /\n' : `User-agent: *
Allow: /

Sitemap: ${siteOrigin}/sitemap.xml
`;

  const sitemapXml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>${escXml(canonicalUrl)}</loc>
    <lastmod>${escXml(lastVerified)}</lastmod>
    <changefreq>monthly</changefreq>
    <priority>1.0</priority>
  </url>
</urlset>
`;

  return {
    indexHtml,
    notFoundHtml: renderNotFoundHtml(model),
    ogSvg: renderOgSvg(model),
    robotsTxt,
    sitemapXml,
  };
}
