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
  ["shows.html", "shows-2/index.html"],
  ["contact.html", "contact/index.html"],
  ["404.html", "404.html"],
];

const navKeys = ["home", "music", "biography", "teaching", "shows", "contact"];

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

function renderPage(layout, page) {
  const { meta, content } = page;
  const robots = meta.noindex ? "noindex, nofollow" : "max-image-preview:large";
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
    ...navValues,
  };

  const render = (template) =>
    template.replace(/\{\{([a-zA-Z0-9]+)\}\}/g, (match, key) => {
      if (!(key in values)) throw new Error(`Unknown template token: ${match}`);
      return values[key];
    });

  return render(layout.replace("{{content}}", render(content)));
}

function writeSitemap() {
  const urls = ["/", "/music/", "/biography/", "/teaching/", "/shows-2/", "/contact/"];
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
    .map((url) => `  <url><loc>${siteUrl}${url}</loc></url>`)
    .join("\n")}\n</urlset>\n`;
  writeFileSync(join(distDir, "sitemap.xml"), xml);
  writeFileSync(join(distDir, "robots.txt"), `User-agent: *\nAllow: /\nSitemap: ${siteUrl}/sitemap.xml\n`);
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
  const html = renderPage(layout, page);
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
