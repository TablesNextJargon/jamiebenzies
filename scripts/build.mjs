import { readFileSync, writeFileSync, cpSync, rmSync, mkdirSync, readdirSync, statSync } from "node:fs";
import { join, dirname } from "node:path";

const root = process.cwd();
const srcDir = join(root, "src");
const pagesDir = join(srcDir, "pages");
const publicDir = join(root, "public");
const distDir = join(root, "dist");

const siteUrl = (process.env.SITE_URL || "https://jamiebenzies.com").replace(/\/$/, "");
const siteConfig = JSON.parse(readFileSync(join(root, "site.config.json"), "utf8"));
const turnstileTestKey = "1x00000000000000000000AA";
const turnstileSiteKey =
  process.env.TURNSTILE_USE_TEST_KEY === "1"
    ? turnstileTestKey
    : process.env.TURNSTILE_SITE_KEY || siteConfig.turnstileSiteKey;

const pageFiles = [
  ["home.html", "index.html"],
  ["music.html", "music/index.html"],
  ["biography.html", "biography/index.html"],
  ["teaching.html", "teaching/index.html"],
  ["shows.html", "shows/index.html"],
  ["contact.html", "contact/index.html"],
  ["privacy.html", "privacy/index.html"],
  ["404.html", "404.html"],
];

const navKeys = ["home", "music", "biography", "teaching", "shows", "contact"];

const personId = `${siteUrl}/#person`;
const websiteId = `${siteUrl}/#website`;
const cykadaId = `${siteUrl}/music/#cykada`;

const person = {
  "@type": "Person",
  "@id": personId,
  name: "Jamie Benzies",
  url: `${siteUrl}/`,
  image: `${siteUrl}/assets/img/hero-jamie.jpg`,
  jobTitle: "Bassist, Composer & Educator",
  description:
    "Jamie Benzies is a London-based bassist, multi-instrumentalist, composer and educator working across jazz, folk, electronic and African music.",
  sameAs: [
    "https://facebook.com/jamiebenzies",
    "https://www.youtube.com/user/benzies123",
    "https://instagram.com/jamiebenzies",
    "https://jamiebenzies.bandcamp.com",
    "https://soundcloud.com/perpetualsoundscape",
  ],
  memberOf: { "@id": cykadaId },
  alumniOf: { "@type": "CollegeOrUniversity", name: "Goldsmiths, University of London" },
  knowsAbout: [
    "Bass guitar",
    "Double bass",
    "Music composition",
    "Jazz",
    "Afrobeat",
    "Improvisation",
    "Music education",
  ],
};

const website = {
  "@type": "WebSite",
  "@id": websiteId,
  url: `${siteUrl}/`,
  name: "Jamie Benzies",
  description: "The official website of bassist, composer and educator Jamie Benzies.",
  publisher: { "@id": personId },
  inLanguage: "en-GB",
};

const cykada = {
  "@type": "MusicGroup",
  "@id": cykadaId,
  name: "Cykada",
  url: "https://cykadaband.bandcamp.com/",
  sameAs: ["https://cykadaband.bandcamp.com/"],
  genre: ["Jazz", "Afrobeat", "Electronic"],
  member: { "@id": personId },
};

const albums = [
  {
    name: "Metamorphosis",
    artist: "Cykada",
    url: "https://cykadaband.bandcamp.com/album/metamorphosis",
    image: `${siteUrl}/assets/img/album-metamorphosis-cover.jpg`,
  },
  {
    name: "Cykada",
    artist: "Cykada",
    url: "https://cykadaband.bandcamp.com/album/cykada",
    image: `${siteUrl}/assets/img/album-cykada-cover.jpg`,
  },
  {
    name: "Divinities of the Earth and the Waters",
    artist: "Mimika Orchestra",
    url: "https://pdvrecords.bandcamp.com/album/divinities-of-the-earth-and-the-waters",
    image: `${siteUrl}/assets/img/album-divinities-cover.jpg`,
  },
  {
    name: "Life On The Street",
    artist: "Afla Sackey & Afrik Bawantu",
    url: "https://ghettolounge.bandcamp.com/album/life-on-the-street",
    image: `${siteUrl}/assets/img/album-life-on-the-street-cover.jpg`,
  },
  {
    name: "JAZZ RE:FRESHED LIVE VOLUME ONE",
    artist: "Myriad Forest",
    url: "https://jazzrefreshed.bandcamp.com/album/jazz-re-freshed-live-volume-one-3",
    image: `${siteUrl}/assets/img/album-jazz-refreshed-cover.jpg`,
  },
];

const shows = [
  { date: "2025-10-25", performer: "Olcay Bayir", venue: "Musicport Festival, Whitby, UK" },
  { date: "2025-10-12", performer: "Oscar Jerome Trio", venue: "De Oosterpoort, Groningen, NL" },
  { date: "2025-10-11", performer: "Oscar Jerome Trio", venue: "PAARD – Grolsch Hall, Den Haag, NL" },
  { date: "2025-09-26", performer: "Terra Collective", venue: "Jago, London, UK" },
  { date: "2025-07-17", performer: "Jamie + Miranda", venue: "Canvas and Cream, Forest Hill, London" },
  { date: "2025-06-14", performer: "Gaiea Sanskrit", venue: "St. Ethelburga's Centre for Peace and Reconciliation, London" },
  { date: "2025-06-12", performer: "Enia Sa", venue: "The Vincent, London" },
  { date: "2025-03-19", performer: "Olcay Bayir", venue: "Mersin, Turkey" },
  { date: "2025-02-19", performer: "Cykada", venue: "Paul's Boutique Record Store, Krakow, Poland" },
  { date: "2025-02-18", performer: "Cykada", venue: "NOSPR Katowice, Poland" },
  { date: "2025-01-03", performer: "George Hadow & Miranda Gray-Aragoneses", venue: "Secret Location" },
  { date: "2024-11-07", performer: "Cykada", venue: "Ronnie Scott's Jazz Club, London, UK" },
];

function musicAlbum(album) {
  const node = {
    "@type": "MusicAlbum",
    name: album.name,
    byArtist: { "@type": "MusicGroup", name: album.artist },
    url: album.url,
  };
  if (album.image) node.image = album.image;
  return node;
}

function buildStructuredData(page, output) {
  if (output === "404.html") return "";

  const { meta } = page;
  const pageTypes = {
    "index.html": "WebPage",
    "music/index.html": "CollectionPage",
    "biography/index.html": "ProfilePage",
    "teaching/index.html": "WebPage",
    "shows/index.html": "CollectionPage",
    "contact/index.html": "ContactPage",
    "privacy/index.html": "WebPage",
  };

  const graph = [person, website, cykada];
  const webPage = {
    "@type": pageTypes[output] || "WebPage",
    "@id": `${meta.canonical}#webpage`,
    url: meta.canonical,
    name: meta.title,
    description: meta.description,
    isPartOf: { "@id": websiteId },
    about: { "@id": personId },
    inLanguage: "en-GB",
    primaryImageOfPage: {
      "@type": "ImageObject",
      url: `${siteUrl}/assets/img/og-image.jpg`,
      width: 1200,
      height: 630,
    },
  };

  if (output === "index.html") {
    webPage.mainEntity = { "@id": personId };
  }

  if (output === "music/index.html") {
    webPage.mainEntity = {
      "@type": "ItemList",
      name: "Music by Jamie Benzies",
      numberOfItems: albums.length,
      itemListElement: albums.map((album, index) => ({
        "@type": "ListItem",
        position: index + 1,
        item: musicAlbum(album),
      })),
    };
  }

  if (output === "biography/index.html") {
    webPage.mainEntity = { "@id": personId };
  }

  if (output === "teaching/index.html") {
    webPage.mainEntity = {
      "@type": "Service",
      "@id": `${siteUrl}/teaching/#service`,
      name: "Bass guitar lessons",
      serviceType: "Bass guitar tuition",
      description:
        "One-to-one bass guitar lessons for all ages and levels, online and in London and Devon.",
      provider: { "@id": personId },
      areaServed: [
        { "@type": "Place", name: "London" },
        { "@type": "Place", name: "Devon" },
        { "@type": "Place", name: "Online" },
      ],
      audience: { "@type": "Audience", audienceType: "Bass players of all ages and levels" },
    };
  }

  if (output === "shows/index.html") {
    webPage.mainEntity = {
      "@type": "ItemList",
      name: "Recent shows",
      numberOfItems: shows.length,
      itemListOrder: "https://schema.org/ItemListOrderDescending",
      itemListElement: shows.map((show, index) => ({
        "@type": "ListItem",
        position: index + 1,
        item: {
          "@type": "MusicEvent",
          name: `${show.performer} @ ${show.venue}`,
          startDate: show.date,
          eventStatus: "https://schema.org/EventScheduled",
          eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
          location: { "@type": "Place", name: show.venue },
          performer: { "@type": "MusicGroup", name: show.performer },
        },
      })),
    };
  }

  graph.push(webPage);

  return `<script type="application/ld+json">${JSON.stringify({
    "@context": "https://schema.org",
    "@graph": graph,
  }).replace(/</g, "\\u003c")}</script>`;
}

function escapeAttr(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function parsePage(file) {
  const raw = readFileSync(join(pagesDir, file), "utf8");
  if (!raw.startsWith("---\n")) throw new Error(`${file}: missing front matter`);
  const end = raw.indexOf("\n---\n", 4);
  if (end === -1) throw new Error(`${file}: unterminated front matter`);
  const meta = JSON.parse(raw.slice(4, end));
  const content = raw.slice(end + 5);
  return { meta, content };
}

function renderPage(layout, page, output) {
  const { meta, content } = page;
  const robots = meta.noindex
    ? "noindex, follow"
    : "index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1";
  const navValues = Object.fromEntries(
    navKeys.map((key) => [`nav${key[0].toUpperCase()}${key.slice(1)}`, meta.nav === key ? 'aria-current="page"' : ""]),
  );

  const values = {
    title: escapeAttr(meta.title),
    description: escapeAttr(meta.description),
    canonical: escapeAttr(meta.canonical),
    robots,
    baseUrl: siteUrl,
    bodyClass: escapeAttr(meta.bodyClass || ""),
    mainClass: escapeAttr(meta.mainClass || ""),
    turnstileSiteKey: escapeAttr(turnstileSiteKey),
    ogType: escapeAttr(meta.ogType || (output === "biography/index.html" ? "profile" : "website")),
    ogImageAlt: "Jamie Benzies, bassist, composer and educator",
    jsonLd: buildStructuredData(page, output),
    ...navValues,
  };

  const render = (template) =>
    template.replace(/\{\{([a-zA-Z0-9]+)\}\}/g, (match, key) => {
      if (!(key in values)) throw new Error(`Unknown template token: ${match}`);
      return values[key];
    });

  return render(layout.replace("{{content}}", () => render(content)));
}

function writeSitemap() {
  const urls = ["/", "/music/", "/biography/", "/teaching/", "/shows/", "/contact/", "/privacy/"];
  const lastmod = new Date().toISOString().slice(0, 10);
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
    .map((url) => `  <url><loc>${siteUrl}${url}</loc><lastmod>${lastmod}</lastmod></url>`)
    .join("\n")}\n</urlset>\n`;
  writeFileSync(join(distDir, "sitemap.xml"), xml);
  writeFileSync(
    join(distDir, "robots.txt"),
    `User-agent: *\nAllow: /\nDisallow: /api/\n\nSitemap: ${siteUrl}/sitemap.xml\n`,
  );
}

function listFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? listFiles(full) : [full];
  });
}

rmSync(distDir, { recursive: true, force: true });
cpSync(publicDir, distDir, { recursive: true });
mkdirSync(distDir, { recursive: true });

const layout = readFileSync(join(srcDir, "layout.html"), "utf8");

for (const [source, output] of pageFiles) {
  const page = parsePage(source);
  const html = renderPage(layout, page, output);
  const target = join(distDir, output);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, html);
  console.log(`built ${output}`);
}

writeSitemap();

for (const file of listFiles(distDir)) {
  const content = readFileSync(file, "utf8");
  const unresolved = content.match(/\{\{[a-zA-Z0-9]+\}\}/);
  if (unresolved) throw new Error(`${file}: unresolved token ${unresolved[0]}`);
}

if (turnstileSiteKey === turnstileTestKey) {
  console.warn("warning: built with the Turnstile test site key (development only)");
}
