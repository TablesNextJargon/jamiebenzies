import test from "node:test";
import assert from "node:assert/strict";

import worker from "../src/worker.js";
import { CONFIRMATION, hostAllowed, validateSubmission } from "../src/forms.js";

const TEST_SECRET = "1x0000000000000000000000000000000AA";

function createEnv(options = {}) {
  const sent = [];
  const stored = [];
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
    DB: {
      prepare(sql) {
        return {
          bind(...args) {
            return {
              async run() {
                stored.push({ sql, args });
                return { meta: { changes: 1 } };
              },
            };
          },
        };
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
  return { env, sent, stored };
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

test("validateSubmission accepts newsletter email only", () => {
  assert.deepEqual(validateSubmission("newsletter", { email: "a@b.com" }), {
    ok: true,
    value: { email: "a@b.com" },
  });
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

test("teaching form accepts optional message", async () => {
  const restore = mockTurnstile({ ...successTurnstile, action: "teaching" });
  const { env, sent } = createEnv();
  const response = await worker.fetch(
    formRequest("/api/teaching", {
      name: "Visitor",
      email: "visitor@example.com",
      "cf-turnstile-response": "token",
    }),
    env,
  );
  restore();

  assert.equal(response.status, 200);
  assert.equal(sent.length, 1);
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

test("newsletter stores the signup and notifies the owner without a Turnstile widget", async () => {
  const { env, stored, sent } = createEnv();
  const response = await worker.fetch(
    formRequest("/api/newsletter", { email: "reader@example.com" }),
    env,
  );

  assert.equal(response.status, 200);
  assert.equal(stored.length, 1);
  assert.match(stored[0].sql, /INSERT INTO newsletter_signups/);
  assert.deepEqual(stored[0].args, ["reader@example.com", "/api/newsletter"]);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, "owner@example.com");
});

test("honeypot submissions are silently ignored", async () => {
  const { env, sent, stored } = createEnv();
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
  assert.equal(stored.length, 0);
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
  const restore = mockTurnstile({ success: true, hostname: "jamiebenzies.com", action: "newsletter" });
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
