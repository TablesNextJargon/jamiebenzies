import { readFileSync, existsSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const dist = join(root, "dist");

if (!existsSync(dist)) {
  console.error("dist/ is missing. Run pnpm build first.");
  process.exit(1);
}

const errors = [];

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}

const files = walk(dist);
const htmlFiles = files.filter((file) => file.endsWith(".html"));

const textFiles = files.filter((file) => /\.(html|css|js|xml|txt)$/.test(file));
const removedAddress = ["info", "jamiebenzies.com"].join("@");
const ownerAddress = ["benzies123", "gmail.com"].join("@");
const forbidden = [
  removedAddress,
  ["info", "jamiebenzies.com"].join("%40"),
  ownerAddress,
  "wp-content",
  "wp-includes",
  "/wp-json/",
  "wpforms",
  "gutena",
  "elementor",
  "Email me directly",
  "To get in touch, discuss lessons or bookings write to",
  "submit-spin",
  "mailto:",
  "[email protected]",
];

for (const file of textFiles) {
  const content = readFileSync(file, "utf8").toLowerCase();
  for (const needle of forbidden) {
    if (content.includes(needle.toLowerCase())) {
      errors.push(`${file}: contains forbidden string "${needle}"`);
    }
  }
  const unresolved = content.match(/\{\{[a-z0-9]+\}\}/);
  if (unresolved) errors.push(`${file}: unresolved template token ${unresolved[0]}`);
}

const pages = {
  "index.html": {
    title: "Jamie Benzies | Bassist, Composer & Educator",
    canonical: "https://jamiebenzies.com/",
    required: ["Cykada Metamorphosis", "2 new singles out on bandcamp!", "Peace and love"],
  },
  "music/index.html": {
    title: "Music | Jamie Benzies — Bassist & Composer",
    canonical: "https://jamiebenzies.com/music/",
    required: ["Original music, collaborations", "bandcamp.com/EmbeddedPlayer", "w.soundcloud.com/player", "youtube.com/embed"],
  },
  "biography/index.html": {
    title: "Biography | Jamie Benzies — Bassist & Composer",
    canonical: "https://jamiebenzies.com/biography/",
    required: [
      "An artist of intention",
      "Kasia Konstance",
      "Gökhan Demirdöğmez",
      "Cykada @ Paul's Boutique, Krakow by Klaudia Krupa",
    ],
  },
  "teaching/index.html": {
    title: "Bass Lessons in London & Online | Jamie Benzies",
    canonical: "https://jamiebenzies.com/teaching/",
    required: [
      "I draw from many fruitful years",
      "fully DBS checked",
      "LOCATION",
      "href=\"/contact/\"",
      "button-link",
    ],
  },
  "shows/index.html": {
    title: "Shows & Tour Dates | Jamie Benzies",
    canonical: "https://jamiebenzies.com/shows/",
    required: ["25/10/2025", "Groningen, NL", "3/01/2025", "7/11/2024", "Live dates and recent performances"],
  },
  "contact/index.html": {
    title: "Contact | Jamie Benzies",
    canonical: "https://jamiebenzies.com/contact/",
    required: ["Get in Touch", "Feel free to reach out", "action=\"/api/contact\"", "data-action=\"contact\"", "href=\"/privacy/\""],
  },
  "privacy/index.html": {
    title: "Privacy Policy | Jamie Benzies",
    canonical: "https://jamiebenzies.com/privacy/",
    required: ["Privacy Policy", "Information we collect", "Information Commissioner's Office", "href=\"/contact/\""],
  },
  "404.html": {
    title: "Page not found - Jamie Benzies",
    canonical: "https://jamiebenzies.com/404.html",
    required: ["Page not found"],
  },
};

for (const [file, expected] of Object.entries(pages)) {
  const path = join(dist, file);
  if (!existsSync(path)) {
    errors.push(`${file}: missing`);
    continue;
  }
  const html = readFileSync(path, "utf8");
  const expectedTitle = expected.title.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  if (!html.includes(`<title>${expectedTitle}</title>`)) errors.push(`${file}: unexpected or missing title`);
  if (!html.includes(`rel="canonical" href="${expected.canonical}"`)) errors.push(`${file}: missing canonical ${expected.canonical}`);
  const description = html.match(/<meta name="description" content="([^"]+)">/);
  if (!description) {
    errors.push(`${file}: missing description`);
  } else if (description[1].length > 160) {
    errors.push(`${file}: description is ${description[1].length} characters (max 160)`);
  } else if (/https?:\/\//.test(description[1])) {
    errors.push(`${file}: description should not contain URLs`);
  }
  if (expected.title.length > 65) errors.push(`${file}: title is ${expected.title.length} characters (max 65)`);
  if (!html.includes('<html lang="en-GB">')) errors.push(`${file}: missing en-GB language`);
  if (!html.includes('property="og:image" content="https://jamiebenzies.com/assets/img/og-image.jpg"')) {
    errors.push(`${file}: missing 1200x630 Open Graph image`);
  }
  if (file === "404.html") {
    if (!html.includes('name="robots" content="noindex, follow"')) errors.push(`${file}: 404 must be noindex, follow`);
  } else {
    if (!html.includes('name="robots" content="index, follow')) errors.push(`${file}: missing indexable robots directive`);
    if (!html.includes('application/ld+json')) errors.push(`${file}: missing structured data`);
  }
  for (const needle of expected.required) {
    if (!html.includes(needle)) errors.push(`${file}: missing required content "${needle}"`);
  }
  if (file !== "404.html") {
    if (!html.includes('id="main"')) errors.push(`${file}: missing main landmark`);
  }
}

const musicHtml = readFileSync(join(dist, "music/index.html"), "utf8");
for (const match of musicHtml.matchAll(/<a class="embed-facade[^"]*"[^>]*data-embed-src="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)) {
  if (!/<img\s/.test(match[2])) errors.push(`music/index.html: facade ${match[1]} has no image`);
}

const siteKeys = [...new Set(htmlFiles.flatMap((file) => [...readFileSync(file, "utf8").matchAll(/data-sitekey="([^"]+)"/g)].map((match) => match[1])))];
if (siteKeys.length === 0) errors.push("No Turnstile site key found in built pages");
if (siteKeys.length > 1) errors.push(`Multiple Turnstile site keys found: ${siteKeys.join(", ")}`);
const siteKey = siteKeys[0] || "";
const isTestKey = siteKey.startsWith("1x00000000000000000000AA") || siteKey.startsWith("2x00000000000000000000AA");
if (process.env.REQUIRE_TURNSTILE_KEY === "1" && (!siteKey || isTestKey)) {
  errors.push("A production Turnstile site key is required for deployment");
}
if (process.env.REQUIRE_TURNSTILE_KEY !== "1" && isTestKey) {
  console.warn("warning: content checks are using a Turnstile test site key (development only)");
}

function resolveLocal(fromFile, reference) {
  if (!reference || reference.startsWith("http://") || reference.startsWith("https://")) return null;
  if (reference.startsWith("//") || reference.startsWith("data:") || reference.startsWith("#")) return null;
  if (reference.startsWith("/api/")) return null;
  const clean = reference.split("#")[0].split("?")[0];
  if (!clean) return null;

  let target;
  if (clean.startsWith("/")) {
    target = join(dist, clean);
  } else {
    target = join(fromFile, "..", clean);
  }

  if (clean.endsWith("/")) target = join(target, "index.html");
  return target;
}

for (const file of htmlFiles) {
  const html = readFileSync(file, "utf8");
  for (const match of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
    const target = resolveLocal(file, match[1]);
    if (target && !existsSync(target)) {
      errors.push(`${file}: broken local reference ${match[1]}`);
    }
  }
  for (const match of html.matchAll(/srcset="([^"]+)"/g)) {
    for (const candidate of match[1].split(",")) {
      const reference = candidate.trim().split(/\s+/)[0];
      const target = resolveLocal(file, reference);
      if (target && !existsSync(target)) {
        errors.push(`${file}: broken local srcset reference ${reference}`);
      }
    }
  }
}

for (const file of files.filter((item) => item.endsWith(".css"))) {
  const css = readFileSync(file, "utf8");
  for (const match of css.matchAll(/url\(["']?([^"')]+)["']?\)/g)) {
    const ref = match[1];
    if (ref.startsWith("data:") || ref.startsWith("http")) continue;
    const target = join(file, "..", ref);
    if (!existsSync(target)) errors.push(`${file}: missing font/asset ${ref}`);
  }
}

if (errors.length) {
  console.error(`Content checks failed (${errors.length}):`);
  for (const error of errors) console.error(`- ${error}`);
  process.exit(1);
}

console.log(`Content checks passed for ${htmlFiles.length} HTML pages.`);
