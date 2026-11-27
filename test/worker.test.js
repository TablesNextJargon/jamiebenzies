import test from "node:test";
import assert from "node:assert/strict";

import worker from "../src/worker.js";
import { CONFIRMATION, hostAllowed, validateSubmission } from "../src/forms.js";

const TEST_SECRET = "1x0000000000000000000000000000000AA";

function createEnv(options = {}) {
  const sent = [];
  const env = {
    TURNSTILE_SECRET: TEST_SECRET,
    OWNER_EMAIL: "owner@example.com",
    FROM_EMAIL: "website@example.com",
    EMAIL_DRY_RUN: "false",
    REQUIRE_ORIGIN: "false",
    TURNSTILE_HOSTNAMES: "jamiebenzies.com,*.workers.dev",
    ALLOWED_HOSTS: "jamiebenzies.com,*.workers.dev",
    EMAIL: {
      async send(message) {
        if (options.rejectEmail) throw new Error("provider rejected");
        sent.push(message);
        return { messageId: "test-message-id" };
      },
    },
    ASSETS: {
      async fetch() {
        return new Response("<html></html>", {
          status: 200,
          headers: { "content-type": "text/html" },
        });
      },
    },
  };
  return { env, sent };
}

function formRequest(path, fields, headers = {}) {
  const body = new FormData();
  for (const [key, value] of Object.entries(fields)) body.append(key, value);
  return new Request(`https://jamiebenzies.com${path}`, {
    method: "POST",
    body,
    headers: { Accept: "application/json", ...headers },
  });
}

function mockTurnstile(result) {
  const original = globalThis.fetch;
  globalThis.fetch = async () =>
    new Response(JSON.stringify(result), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  return () => {
    globalThis.fetch = original;
  };
}

const successTurnstile = { success: true, hostname: "jamiebenzies.com", action: "contact" };

test("validateSubmission rejects invalid emails", () => {
  assert.equal(validateSubmission("contact", { name: "A", email: "nope", message: "Hi" }).error, "invalid_email");
  assert.equal(validateSubmission("contact", { name: "A", email: "a@b.com\r\nBcc: x", message: "Hi" }).error, "invalid_email");
});

test("hostAllowed supports exact hosts and wildcards", () => {
  assert.equal(hostAllowed("jamiebenzies.com", "jamiebenzies.com,*.workers.dev"), true);
  assert.equal(hostAllowed("preview.jamiebenzies.workers.dev", "jamiebenzies.com,*.workers.dev"), true);
  assert.equal(hostAllowed("evil.com", "jamiebenzies.com,*.workers.dev"), false);
});

test("contact form sends only to configured owner with visitor reply-to", async () => {
  const restore = mockTurnstile(successTurnstile);
  const { env, sent } = createEnv();
  const response = await worker.fetch(
    formRequest("/api/contact", {
      name: "Visitor",
      email: "visitor@example.com",
      message: "Hello",
      "cf-turnstile-response": "token",
    }),
    env,
  );
  restore();

  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.ok, true);
  assert.equal(body.message, CONFIRMATION);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, "owner@example.com");
  assert.equal(sent[0].from, "website@example.com");
  assert.equal(sent[0].replyTo, "visitor@example.com");
  assert.match(sent[0].text, /Hello/);
});

test("invalid email is rejected before email delivery", async () => {
  const restore = mockTurnstile(successTurnstile);
  const { env, sent } = createEnv();
  const response = await worker.fetch(
    formRequest("/api/contact", {
      name: "Visitor",
      email: "not-an-email",
      message: "Hello",
      "cf-turnstile-response": "token",
    }),
    env,
  );
  restore();

  assert.equal(response.status, 400);
  assert.equal((await response.json()).ok, false);
  assert.equal(sent.length, 0);
});

test("missing Turnstile token is rejected", async () => {
  const { env, sent } = createEnv();
  const response = await worker.fetch(
    formRequest("/api/contact", { name: "Visitor", email: "visitor@example.com", message: "Hello" }),
    env,
  );
  assert.equal(response.status, 400);
  assert.equal(sent.length, 0);
});

test("expired Turnstile challenge returns a retryable message", async () => {
  const restore = mockTurnstile({ success: false, "error-codes": ["timeout-or-duplicate"] });
  const { env } = createEnv();
  const response = await worker.fetch(
    formRequest("/api/contact", {
      name: "Visitor",
      email: "visitor@example.com",
      message: "Hello",
      "cf-turnstile-response": "token",
    }),
    env,
  );
  restore();

  assert.equal(response.status, 400);
  assert.match((await response.json()).message, /expired/i);
});

test("failed email delivery is reported honestly", async () => {
  const restore = mockTurnstile(successTurnstile);
  const { env } = createEnv({ rejectEmail: true });
  const response = await worker.fetch(
    formRequest("/api/contact", {
      name: "Visitor",
      email: "visitor@example.com",
      message: "Hello",
      "cf-turnstile-response": "token",
    }),
    env,
  );
  restore();

  assert.equal(response.status, 502);
  assert.equal((await response.json()).ok, false);
});

test("honeypot submissions are silently ignored", async () => {
  const { env, sent } = createEnv();
  const response = await worker.fetch(
    formRequest("/api/contact", {
      name: "Bot",
      email: "bot@example.com",
      message: "spam",
      website: "https://spam.example",
      "cf-turnstile-response": "token",
    }),
    env,
  );

  assert.equal(response.status, 200);
  assert.equal(sent.length, 0);
});

test("oversized bodies are rejected", async () => {
  const { env } = createEnv();
  const response = await worker.fetch(
    formRequest("/api/contact", {
      name: "Visitor",
      email: "visitor@example.com",
      message: "x".repeat(20000),
      "cf-turnstile-response": "token",
    }),
    env,
  );

  assert.equal(response.status, 413);
});

test("missing origin is rejected when required", async () => {
  const { env } = createEnv();
  env.REQUIRE_ORIGIN = "true";
  const response = await worker.fetch(
    formRequest("/api/contact", {
      name: "Visitor",
      email: "visitor@example.com",
      message: "Hello",
      "cf-turnstile-response": "token",
    }),
    env,
  );

  assert.equal(response.status, 403);
});

test("shows routes use /shows/ and preserve the legacy /shows-2/ URL", async () => {
  const { env } = createEnv();
  const slash = await worker.fetch(new Request("https://jamiebenzies.com/shows?x=1"), env);
  assert.equal(slash.status, 301);
  assert.equal(slash.headers.get("location"), "https://jamiebenzies.com/shows/?x=1");

  const legacy = await worker.fetch(new Request("https://jamiebenzies.com/shows-2/"), env);
  assert.equal(legacy.status, 301);
  assert.equal(legacy.headers.get("location"), "https://jamiebenzies.com/shows/");
});


test("index.html duplicates redirect to canonical routes", async () => {
  const { env } = createEnv();
  const home = await worker.fetch(new Request("https://jamiebenzies.com/index.html"), env);
  assert.equal(home.status, 301);
  assert.equal(home.headers.get("location"), "https://jamiebenzies.com/");

  const music = await worker.fetch(new Request("https://jamiebenzies.com/music/index.html?x=1"), env);
  assert.equal(music.status, 301);
  assert.equal(music.headers.get("location"), "https://jamiebenzies.com/music/?x=1");
});

test("production secret rejects a hostname mismatch", async () => {
  const restore = mockTurnstile({ success: true, hostname: "evil.example", action: "contact" });
  const { env } = createEnv();
  env.TURNSTILE_SECRET = "production-secret";
  const response = await worker.fetch(
    formRequest("/api/contact", {
      name: "Visitor",
      email: "visitor@example.com",
      message: "Hello",
      "cf-turnstile-response": "token",
    }),
    env,
  );
  restore();

  assert.equal(response.status, 400);
});

test("production secret rejects an action mismatch", async () => {
  const restore = mockTurnstile({ success: true, hostname: "jamiebenzies.com", action: "other" });
  const { env } = createEnv();
  env.TURNSTILE_SECRET = "production-secret";
  const response = await worker.fetch(
    formRequest("/api/contact", {
      name: "Visitor",
      email: "visitor@example.com",
      message: "Hello",
      "cf-turnstile-response": "token",
    }),
    env,
  );
  restore();

  assert.equal(response.status, 400);
});

test("production secret accepts an exact hostname and action", async () => {
  const restore = mockTurnstile({ success: true, hostname: "jamiebenzies.com", action: "contact" });
  const { env, sent } = createEnv();
  env.TURNSTILE_SECRET = "production-secret";
  const response = await worker.fetch(
    formRequest("/api/contact", {
      name: "Visitor",
      email: "visitor@example.com",
      message: "Hello",
      "cf-turnstile-response": "token",
    }),
    env,
  );
  restore();

  assert.equal(response.status, 200);
  assert.equal(sent.length, 1);
});

test("overlong Turnstile tokens are rejected before verification", async () => {
  const { env, sent } = createEnv();
  const response = await worker.fetch(
    formRequest("/api/contact", {
      name: "Visitor",
      email: "visitor@example.com",
      message: "Hello",
      "cf-turnstile-response": "x".repeat(2049),
    }),
    env,
  );

  assert.equal(response.status, 400);
  assert.equal(sent.length, 0);
});

test("static responses receive security headers", async () => {
  const { env } = createEnv();
  const response = await worker.fetch(new Request("https://jamiebenzies.com/"), env);
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-security-policy"), /default-src 'self'/);
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  assert.equal(response.headers.get("referrer-policy"), "strict-origin-when-cross-origin");
});

test("www redirects cannot escape the apex domain", async () => {
  const { env } = createEnv();
  const response = await worker.fetch(
    new Request("https://www.jamiebenzies.com//evil.example/phish?x=1"),
    env,
  );

  assert.equal(response.status, 301);
  const location = new URL(response.headers.get("location"));
  assert.equal(location.origin, "https://jamiebenzies.com");
  assert.equal(location.pathname, "//evil.example/phish");
});

test("http requests are redirected to https", async () => {
  const { env } = createEnv();
  const get = await worker.fetch(new Request("http://jamiebenzies.com/music?x=1"), env);
  assert.equal(get.status, 301);
  assert.equal(get.headers.get("location"), "https://jamiebenzies.com/music?x=1");

  const post = await worker.fetch(
    new Request("http://jamiebenzies.com/api/contact", { method: "POST" }),
    env,
  );
  assert.equal(post.status, 308);
  assert.equal(post.headers.get("location"), "https://jamiebenzies.com/api/contact");
});

test("removed newsletter endpoint returns 404", async () => {
  const { env } = createEnv();
  const response = await worker.fetch(
    formRequest("/api/newsletter", { email: "reader@example.com" }),
    env,
  );

  assert.equal(response.status, 404);
  assert.equal((await response.json()).ok, false);
});

test("removed teaching endpoint returns 404", async () => {
  const { env } = createEnv();
  const response = await worker.fetch(
    formRequest("/api/teaching", { name: "Visitor", email: "visitor@example.com" }),
    env,
  );

  assert.equal(response.status, 404);
});

test("redirects and API responses receive security headers", async () => {
  const { env } = createEnv();
  const redirect = await worker.fetch(new Request("https://www.jamiebenzies.com/"), env);
  assert.match(redirect.headers.get("content-security-policy"), /default-src 'self'/);
  assert.equal(redirect.headers.get("strict-transport-security"), "max-age=63072000; includeSubDomains");

  const api = await worker.fetch(new Request("https://jamiebenzies.com/api/contact"), env);
  assert.equal(api.status, 405);
  assert.match(api.headers.get("content-security-policy"), /default-src 'self'/);
  assert.equal(api.headers.get("x-content-type-options"), "nosniff");
});

test("preview deployments are noindex", async () => {
  const { env } = createEnv();
  const page = await worker.fetch(
    new Request("https://jamiebenzies-website.jamiebenzies-cloudflare.workers.dev/"),
    env,
  );
  assert.equal(page.headers.get("x-robots-tag"), "noindex");

  const robots = await worker.fetch(
    new Request("https://jamiebenzies-website.jamiebenzies-cloudflare.workers.dev/robots.txt"),
    env,
  );
  assert.equal(robots.status, 200);
  assert.match(await robots.text(), /Disallow: \//);

  const apex = await worker.fetch(new Request("https://jamiebenzies.com/"), env);
  assert.equal(apex.headers.get("x-robots-tag"), null);
});
