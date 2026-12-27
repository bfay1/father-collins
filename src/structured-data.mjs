function slugify(input) {
  return String(input)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

function resolveImageUrl(src, origin) {
  if (/^https?:\/\//i.test(src)) return src;
  return new URL(src.replace(/^\.\//, '/'), origin).href;
}

export function buildStructuredData(model, siteOrigin) {
  const origin = siteOrigin.replace(/\/+$/, '');
  const { subject } = model.biography;
  const personId = `${origin}/#person`;
  const websiteId = `${origin}/#website`;

  const websiteNode = {
    '@type': 'WebSite',
    '@id': websiteId,
    name: `${subject.displayName} · Parish Priest and Pauline Scholar`,
    url: `${origin}/`,
    description: subject.tagline,
    inLanguage: 'en',
    about: { '@id': personId },
  };

  const personNode = {
    '@type': 'Person',
    '@id': personId,
    name: subject.fullName,
    alternateName: [subject.displayName, subject.familiarName],
    honorificPrefix: 'Rev.',
    honorificSuffix: 'Doctor of Sacred Theology',
    jobTitle: 'Catholic Priest and New Testament Scholar',
    description: subject.coreArc,
    birthDate: subject.birthDate,
    birthPlace: {
      '@type': 'Place',
      name: subject.birthPlace,
    },
    alumniOf: [
      {
        '@type': 'EducationalOrganization',
        name: 'La Salle Academy',
        url: 'https://www.lasalle-academy.org/news-detail?pk=637860',
      },
      {
        '@type': 'CollegeOrUniversity',
        name: 'Katholieke Universiteit Leuven',
      },
    ],
    affiliation: [
      {
        '@type': 'Organization',
        name: subject.diocese,
      },
      {
        '@type': 'CollegeOrUniversity',
        name: 'Katholieke Universiteit Leuven',
      },
      {
        '@type': 'CollegeOrUniversity',
        name: 'The Catholic University of America',
      },
      {
        '@type': 'CollegeOrUniversity',
        name: 'Brown University',
      },
    ],
    knowsAbout: [
      'St. Paul',
      'New Testament Exegesis',
      'Pauline Epistles',
      '1 and 2 Thessalonians',
      '1 and 2 Corinthians',
      'Pastoral Epistles',
    ],
    sameAs: subject.authorities.map((a) => a.url),
  };

  if (model.family.portrait) {
    personNode.image = resolveImageUrl(model.family.portrait.src, origin);
  }

  const workNodes = [];
  for (const pillar of model.paulineWorks.pillars) {
    for (const work of pillar.works) {
      const workId = `${origin}/#work-${slugify(`${work.year}-${work.title}`)}`;
      if (work.kind === 'Book') {
        const book = {
          '@type': 'Book',
          '@id': workId,
          name: work.title,
          [work.role]: { '@id': personId },
          ...(work.year ? { datePublished: String(work.year) } : {}),
          isbn: work.isbn,
          publisher: {
            '@type': 'Organization',
            name: work.publisher,
          },
          description: work.significance + (work.editionNote ? ` ${work.editionNote}` : ''),
          url: work.url,
          inLanguage: 'en',
        };
        if (work.series) {
          book.isPartOf = {
            '@type': 'BookSeries',
            name: work.series,
          };
        }
        workNodes.push(book);
      } else {
        const article = {
          '@type': work.kind,
          '@id': workId,
          ...(work.kind === 'ScholarlyArticle' ? { headline: work.title } : {}),
          name: work.title,
          [work.role]: { '@id': personId },
          ...(work.year ? { datePublished: String(work.year) } : {}),
          publisher: {
            '@type': 'Organization',
            name: work.publisher,
          },
          description: work.significance + (work.editionNote ? ` ${work.editionNote}` : ''),
          url: work.url,
          inLanguage: 'en',
        };
        if (work.series) {
          article.isPartOf = {
            '@type': 'CreativeWorkSeries',
            name: work.series,
          };
        }
        if (work.kind === 'Chapter' && work.isbn) {
          article.isPartOf = { '@type': 'Book', name: work.series, isbn: work.isbn };
        }
        workNodes.push(article);
      }
    }
  }

  return {
    '@context': 'https://schema.org',
    '@graph': [websiteNode, personNode, ...workNodes],
  };
}
