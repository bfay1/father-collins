const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const ALLOWED_TRACKS = new Set(['providence-parish', 'scholarship']);
const ALLOWED_AUDIENCES = new Set(['general', 'preachers', 'scholars']);
const ALLOWED_REF_CATEGORIES = new Set(['authority', 'institutional', 'scholarly', 'publisher', 'reference', 'family']);

function fail(pathLabel, message) {
  throw new Error(`Invalid ${pathLabel}: ${message}`);
}

function requireObject(value, pathLabel) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    fail(pathLabel, 'expected an object');
  }
  return value;
}

function requireString(value, pathLabel) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    fail(pathLabel, 'expected a non-empty string');
  }
  return value.trim();
}

function optionalString(value, pathLabel) {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string' || value.trim().length === 0) {
    fail(pathLabel, 'expected a non-empty string or null');
  }
  return value.trim();
}

function requireInteger(value, pathLabel) {
  if (!Number.isInteger(value)) {
    fail(pathLabel, 'expected an integer');
  }
  return value;
}

function requireUrl(value, pathLabel) {
  const raw = requireString(value, pathLabel);
  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    fail(pathLabel, `malformed URL "${raw}"`);
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    fail(pathLabel, `unsupported protocol "${parsed.protocol}"`);
  }
  return parsed.href;
}

function requireIsoDate(value, pathLabel) {
  const raw = requireString(value, pathLabel);
  if (!ISO_DATE_RE.test(raw)) {
    fail(pathLabel, `expected YYYY-MM-DD date, got "${raw}"`);
  }
  return raw;
}

function requireArray(value, pathLabel, minLength = 1) {
  if (!Array.isArray(value)) {
    fail(pathLabel, 'expected an array');
  }
  if (value.length < minLength) {
    fail(pathLabel, `expected at least ${minLength} item(s)`);
  }
  return value;
}

function parsePortraitSrc(value, pathLabel) {
  const raw = requireString(value, pathLabel);
  if (/^https?:\/\//i.test(raw)) {
    return requireUrl(raw, pathLabel);
  }
  const cleaned = raw.replace(/^\.?\//, '');
  if (cleaned.includes('..') || !cleaned.startsWith('assets/')) {
    fail(pathLabel, 'expected an https URL or a relative path under assets/');
  }
  return `./${cleaned}`;
}

export function parseSiteOrigin(raw) {
  const value = raw === undefined || raw === null || String(raw).trim() === ''
    ? 'https://elaborate-fairy-f38a3d.netlify.app'
    : String(raw).trim();
  const parsed = new URL(requireUrl(value, 'SITE_URL'));
  return parsed.origin;
}

function parseBiography(raw) {
  const doc = requireObject(raw, 'biography');
  const schemaVersion = requireString(doc.schemaVersion, 'biography.schemaVersion');
  const lastVerified = requireIsoDate(doc.lastVerified, 'biography.lastVerified');

  const rawSubject = requireObject(doc.subject, 'biography.subject');
  const subject = {
    fullName: requireString(rawSubject.fullName, 'biography.subject.fullName'),
    displayName: requireString(rawSubject.displayName, 'biography.subject.displayName'),
    familiarName: requireString(rawSubject.familiarName, 'biography.subject.familiarName'),
    birthDate: requireIsoDate(rawSubject.birthDate, 'biography.subject.birthDate'),
    birthPlace: requireString(rawSubject.birthPlace, 'biography.subject.birthPlace'),
    diocese: requireString(rawSubject.diocese, 'biography.subject.diocese'),
    ordinationYear: requireInteger(rawSubject.ordinationYear, 'biography.subject.ordinationYear'),
    tagline: requireString(rawSubject.tagline, 'biography.subject.tagline'),
    coreArc: requireString(rawSubject.coreArc, 'biography.subject.coreArc'),
    authorities: requireArray(rawSubject.authorities, 'biography.subject.authorities', 1).map((item, idx) => {
      const a = requireObject(item, `biography.subject.authorities[${idx}]`);
      return {
        label: requireString(a.label, `biography.subject.authorities[${idx}].label`),
        id: requireString(a.id, `biography.subject.authorities[${idx}].id`),
        url: requireUrl(a.url, `biography.subject.authorities[${idx}].url`),
      };
    }),
  };

  const references = requireArray(doc.references, 'biography.references', 1).map((item, idx) => {
    const r = requireObject(item, `biography.references[${idx}]`);
    const category = requireString(r.category, `biography.references[${idx}].category`);
    if (!ALLOWED_REF_CATEGORIES.has(category)) {
      fail(`biography.references[${idx}].category`, `unexpected category "${category}"`);
    }
    return {
      id: requireString(r.id, `biography.references[${idx}].id`),
      number: idx + 1,
      category,
      citation: requireString(r.citation, `biography.references[${idx}].citation`),
      note: requireString(r.note, `biography.references[${idx}].note`),
      url: r.url ? requireUrl(r.url, `biography.references[${idx}].url`) : null,
      urlLabel: optionalString(r.urlLabel, `biography.references[${idx}].urlLabel`),
    };
  });

  const referenceMap = new Map(references.map((r) => [r.id, r]));
  function parseCitationIds(rawIds, pathLabel) {
    return requireArray(rawIds, pathLabel, 1).map((id, idx) => {
      const key = requireString(id, `${pathLabel}[${idx}]`);
      if (!referenceMap.has(key)) {
        fail(`${pathLabel}[${idx}]`, `unknown reference id "${key}"`);
      }
      return key;
    });
  }

  const rawNarrative = requireObject(doc.vocationNarrative, 'biography.vocationNarrative');
  const vocationNarrative = {
    heading: requireString(rawNarrative.heading, 'biography.vocationNarrative.heading'),
    paragraphs: requireArray(rawNarrative.paragraphs, 'biography.vocationNarrative.paragraphs', 1).map((p, idx) => {
      const para = requireObject(p, `biography.vocationNarrative.paragraphs[${idx}]`);
      return {
        text: requireString(para.text, `biography.vocationNarrative.paragraphs[${idx}].text`),
        citationIds: parseCitationIds(para.citationIds, `biography.vocationNarrative.paragraphs[${idx}].citationIds`),
      };
    }),
  };

  const timeline = requireArray(doc.timeline, 'biography.timeline', 1).map((item, idx) => {
    const t = requireObject(item, `biography.timeline[${idx}]`);
    const track = requireString(t.track, `biography.timeline[${idx}].track`);
    if (!ALLOWED_TRACKS.has(track)) {
      fail(`biography.timeline[${idx}].track`, `unexpected track "${track}"`);
    }
    return {
      year: requireString(t.year, `biography.timeline[${idx}].year`),
      sortYear: requireInteger(t.sortYear, `biography.timeline[${idx}].sortYear`),
      track,
      title: requireString(t.title, `biography.timeline[${idx}].title`),
      institution: requireString(t.institution, `biography.timeline[${idx}].institution`),
      location: requireString(t.location, `biography.timeline[${idx}].location`),
      summary: requireString(t.summary, `biography.timeline[${idx}].summary`),
      citationIds: parseCitationIds(t.citationIds, `biography.timeline[${idx}].citationIds`),
      sources: requireArray(t.sources, `biography.timeline[${idx}].sources`, 1).map((src, sIdx) => {
        const s = requireObject(src, `biography.timeline[${idx}].sources[${sIdx}]`);
        return {
          label: requireString(s.label, `biography.timeline[${idx}].sources[${sIdx}].label`),
          url: requireUrl(s.url, `biography.timeline[${idx}].sources[${sIdx}].url`),
        };
      }),
    };
  });

  const honorsAndLeadership = requireArray(doc.honorsAndLeadership, 'biography.honorsAndLeadership', 1).map((item, idx) => {
    const h = requireObject(item, `biography.honorsAndLeadership[${idx}]`);
    return {
      year: requireString(h.year, `biography.honorsAndLeadership[${idx}].year`),
      title: requireString(h.title, `biography.honorsAndLeadership[${idx}].title`),
      detail: requireString(h.detail, `biography.honorsAndLeadership[${idx}].detail`),
      citationIds: parseCitationIds(h.citationIds, `biography.honorsAndLeadership[${idx}].citationIds`),
      sourceLabel: requireString(h.sourceLabel, `biography.honorsAndLeadership[${idx}].sourceLabel`),
      sourceUrl: requireUrl(h.sourceUrl, `biography.honorsAndLeadership[${idx}].sourceUrl`),
    };
  });

  return {
    schemaVersion,
    lastVerified,
    subject,
    vocationNarrative,
    timeline,
    honorsAndLeadership,
    references,
  };
}

function parsePaulineWorks(raw) {
  const doc = requireObject(raw, 'paulineWorks');
  const schemaVersion = requireString(doc.schemaVersion, 'paulineWorks.schemaVersion');
  const lastVerified = requireIsoDate(doc.lastVerified, 'paulineWorks.lastVerified');

  const rawOverview = requireObject(doc.overview, 'paulineWorks.overview');
  const overview = {
    headline: requireString(rawOverview.headline, 'paulineWorks.overview.headline'),
    thesis: requireString(rawOverview.thesis, 'paulineWorks.overview.thesis'),
  };

  const pillars = requireArray(doc.pillars, 'paulineWorks.pillars', 1).map((item, pIdx) => {
    const p = requireObject(item, `paulineWorks.pillars[${pIdx}]`);
    return {
      id: requireString(p.id, `paulineWorks.pillars[${pIdx}].id`),
      order: requireString(p.order, `paulineWorks.pillars[${pIdx}].order`),
      epistles: requireString(p.epistles, `paulineWorks.pillars[${pIdx}].epistles`),
      title: requireString(p.title, `paulineWorks.pillars[${pIdx}].title`),
      summary: requireString(p.summary, `paulineWorks.pillars[${pIdx}].summary`),
      works: requireArray(p.works, `paulineWorks.pillars[${pIdx}].works`, 1).map((workItem, wIdx) => {
        const w = requireObject(workItem, `paulineWorks.pillars[${pIdx}].works[${wIdx}]`);
        const audience = requireString(w.audience, `paulineWorks.pillars[${pIdx}].works[${wIdx}].audience`);
        if (!ALLOWED_AUDIENCES.has(audience)) {
          fail(`paulineWorks.pillars[${pIdx}].works[${wIdx}].audience`, `unexpected audience "${audience}"`);
        }
        return {
          title: requireString(w.title, `paulineWorks.pillars[${pIdx}].works[${wIdx}].title`),
          year: w.year == null ? null : requireInteger(w.year, `paulineWorks.pillars[${pIdx}].works[${wIdx}].year`),
          role: w.role === 'editor' ? 'editor' : 'author',
          kind: w.kind || (w.isbn ? 'Book' : 'ScholarlyArticle'),
          editionNote: optionalString(w.editionNote, `paulineWorks.pillars[${pIdx}].works[${wIdx}].editionNote`),
          publisher: requireString(w.publisher, `paulineWorks.pillars[${pIdx}].works[${wIdx}].publisher`),
          series: optionalString(w.series, `paulineWorks.pillars[${pIdx}].works[${wIdx}].series`),
          isbn: optionalString(w.isbn, `paulineWorks.pillars[${pIdx}].works[${wIdx}].isbn`),
          audience,
          significance: requireString(w.significance, `paulineWorks.pillars[${pIdx}].works[${wIdx}].significance`),
          url: requireUrl(w.url, `paulineWorks.pillars[${pIdx}].works[${wIdx}].url`),
          urlLabel: requireString(w.urlLabel, `paulineWorks.pillars[${pIdx}].works[${wIdx}].urlLabel`),
        };
      }),
    };
  });

  const readingPaths = requireArray(doc.readingPaths, 'paulineWorks.readingPaths', 1).map((item, idx) => {
    const rp = requireObject(item, `paulineWorks.readingPaths[${idx}]`);
    return {
      id: requireString(rp.id, `paulineWorks.readingPaths[${idx}].id`),
      audience: requireString(rp.audience, `paulineWorks.readingPaths[${idx}].audience`),
      prompt: requireString(rp.prompt, `paulineWorks.readingPaths[${idx}].prompt`),
      startWith: requireString(rp.startWith, `paulineWorks.readingPaths[${idx}].startWith`),
      thenRead: requireString(rp.thenRead, `paulineWorks.readingPaths[${idx}].thenRead`),
      why: requireString(rp.why, `paulineWorks.readingPaths[${idx}].why`),
    };
  });

  const criticalReception = requireArray(doc.criticalReception, 'paulineWorks.criticalReception', 1).map((item, idx) => {
    const r = requireObject(item, `paulineWorks.criticalReception[${idx}]`);
    return {
      reviewer: requireString(r.reviewer, `paulineWorks.criticalReception[${idx}].reviewer`),
      journal: requireString(r.journal, `paulineWorks.criticalReception[${idx}].journal`),
      year: requireInteger(r.year, `paulineWorks.criticalReception[${idx}].year`),
      workReviewed: requireString(r.workReviewed, `paulineWorks.criticalReception[${idx}].workReviewed`),
      bibliographicDetail: optionalString(r.bibliographicDetail, `paulineWorks.criticalReception[${idx}].bibliographicDetail`),
      note: requireString(r.note, `paulineWorks.criticalReception[${idx}].note`),
      url: requireUrl(r.url, `paulineWorks.criticalReception[${idx}].url`),
    };
  });

  return {
    schemaVersion,
    lastVerified,
    overview,
    pillars,
    readingPaths,
    criticalReception,
  };
}

function parseFamilyAndParish(raw) {
  const doc = requireObject(raw, 'familyAndParish');
  const schemaVersion = requireString(doc.schemaVersion, 'familyAndParish.schemaVersion');

  let portrait = null;
  if (doc.portrait !== null && doc.portrait !== undefined) {
    const p = requireObject(doc.portrait, 'familyAndParish.portrait');
    portrait = {
      src: parsePortraitSrc(p.src, 'familyAndParish.portrait.src'),
      alt: requireString(p.alt, 'familyAndParish.portrait.alt'),
      caption: requireString(p.caption, 'familyAndParish.portrait.caption'),
      credit: optionalString(p.credit, 'familyAndParish.portrait.credit'),
    };
  }

  const rawMemories = doc.memories === undefined || doc.memories === null ? [] : doc.memories;
  const memories = requireArray(rawMemories, 'familyAndParish.memories', 0).map((item, idx) => {
    const m = requireObject(item, `familyAndParish.memories[${idx}]`);
    return {
      contributor: requireString(m.contributor, `familyAndParish.memories[${idx}].contributor`),
      relationship: requireString(m.relationship, `familyAndParish.memories[${idx}].relationship`),
      text: requireString(m.text, `familyAndParish.memories[${idx}].text`),
      date: optionalString(m.date, `familyAndParish.memories[${idx}].date`),
    };
  });

  return {
    schemaVersion,
    portrait,
    memories,
  };
}

export function parseMonographData({ biography, paulineWorks, familyAndParish }) {
  return {
    biography: parseBiography(biography),
    paulineWorks: parsePaulineWorks(paulineWorks),
    family: parseFamilyAndParish(familyAndParish),
  };
}
