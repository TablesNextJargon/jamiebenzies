const MAX_BODY_BYTES = 16 * 1024;
const MAX_NAME = 100;
const MAX_EMAIL = 254;
const MAX_MESSAGE = 5000;

export const CONFIRMATION = "Thanks for contacting us! We will be in touch with you shortly.";

const KINDS = {
  contact: {
    action: "contact",
    subject: "New Contact Enquiry",
  },
  teaching: {
    action: "teaching",
    subject: "New Teaching Enquiry",
  },
  newsletter: {
    action: "newsletter",
    subject: "New Newsletter Signup Form Entry",
  },
};

const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  "Strict-Transport-Security": "max-age=63072000; includeSubDomains",
  "Content-Security-Policy": [
    "default-src 'self'",
    "script-src 'self' https://challenges.cloudflare.com",
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self'",
    "img-src 'self' data:",
    "frame-src https://www.youtube.com https://bandcamp.com https://w.soundcloud.com https://challenges.cloudflare.com",
    "connect-src 'self' https://challenges.cloudflare.com",
    "form-action 'self'",
    "base-uri 'self'",
    "frame-ancestors 'none'",
    "upgrade-insecure-requests",
  ].join("; "),
};

const ERROR_MESSAGES = {
  invalid_request: "Please check the form and try again.",
  missing_name: "Please enter your name.",
  invalid_email: "Please enter a valid email address.",
  message_too_long: "Please shorten your message.",
  name_too_long: "Please shorten your name.",
  verification_required: "Please complete the verification and try again.",
  verification_failed: "Verification failed. Please try again.",
  verification_expired: "Your verification expired. Please try again.",
  verification_unavailable: "Verification is temporarily unavailable. Please try again.",
  forbidden_origin: "This request did not come from the Jamie Benzies website.",
  email_failed: "We couldn't send your message right now. Please try again.",
  newsletter_failed: "We couldn't save your subscription right now. Please try again.",
  config_error: "The form service is not configured yet. Please try again later.",
  method_not_allowed: "This endpoint only accepts form submissions.",
  not_found: "Not found.",
};

export function withSecurityHeaders(response) {
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
    headers.set(name, value);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export async function handleApi(request, env, url) {
  const kind = url.pathname.replace(/^\/api\//, "").replace(/\/$/, "");

  if (!(kind in KINDS)) {
    return jsonResponse(404, { ok: false, message: ERROR_MESSAGES.not_found });
  }

  if (request.method !== "POST") {
    return jsonResponse(405, { ok: false, message: ERROR_MESSAGES.method_not_allowed }, { Allow: "POST" });
  }

  const wantsJson = (request.headers.get("accept") || "").includes("application/json");

  try {
    const parsed = await readInput(request);
    if (!parsed.ok) {
      return fail(wantsJson, parsed.status, "invalid_request");
    }
    const input = parsed.value;

    if (!originAllowed(request, env)) {
      return fail(wantsJson, 403, "forbidden_origin");
    }

    if (input.website) {
      return success(wantsJson);
    }

    const validation = validateSubmission(kind, input);
    if (!validation.ok) {
      return fail(wantsJson, 400, validation.error);
    }

    if (kind !== "newsletter") {
      const turnstile = await verifyTurnstile(request, env, input, KINDS[kind].action);
      if (!turnstile.ok) {
        return fail(wantsJson, turnstile.status, turnstile.error);
      }
    }

    if (kind === "newsletter") {
      const stored = await storeNewsletter(env, validation.value.email, url.pathname);
      if (!stored.ok) {
        console.error("newsletter store failed");
        return fail(wantsJson, 500, "newsletter_failed");
      }
    }

    const sent = await sendEnquiry(env, kind, validation.value, url);
    if (!sent.ok) {
      console.error(`email send failed for ${kind}`);
      return fail(wantsJson, 502, kind === "newsletter" ? "newsletter_failed" : "email_failed");
    }

    return success(wantsJson);
  } catch (error) {
    console.error("form handler error", error && error.name ? error.name : "unknown");
    return fail(wantsJson, 500, "invalid_request");
  }
}

async function readInput(request) {
  const declared = Number(request.headers.get("content-length") || "0");
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
    return { ok: false, status: 413 };
  }

  const buffer = await request.arrayBuffer();
  if (buffer.byteLength > MAX_BODY_BYTES) {
    return { ok: false, status: 413 };
  }

  const contentType = request.headers.get("content-type") || "application/x-www-form-urlencoded";
  try {
    if (contentType.includes("application/json")) {
      const parsed = JSON.parse(new TextDecoder().decode(buffer));
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        return { ok: false, status: 400 };
      }
      return {
        ok: true,
        value: Object.fromEntries(
          Object.entries(parsed)
            .filter(([, value]) => typeof value === "string")
            .map(([key, value]) => [key, value]),
        ),
      };
    }

    const formData = await new Response(buffer, { headers: { "content-type": contentType } }).formData();
    const result = {};
    for (const [key, value] of formData.entries()) {
      if (typeof value === "string") result[key] = value;
    }
    return { ok: true, value: result };
  } catch (error) {
    return { ok: false, status: 400 };
  }
}

export function validateSubmission(kind, input) {
  const email = clean(input.email);
  if (!email || email.length > MAX_EMAIL || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || /[\r\n]/.test(email)) {
    return { ok: false, error: "invalid_email" };
  }

  if (kind === "newsletter") {
    return { ok: true, value: { email } };
  }

  const name = clean(input.name);
  if (!name) return { ok: false, error: "missing_name" };
  if (name.length > MAX_NAME || /[\r\n]/.test(name)) return { ok: false, error: "name_too_long" };

  const message = typeof input.message === "string" ? input.message.replace(/\0/g, "").trim() : "";
  if (message.length > MAX_MESSAGE) return { ok: false, error: "message_too_long" };

  return { ok: true, value: { name, email, message } };
}

async function verifyTurnstile(request, env, input, expectedAction) {
  const secret = env.TURNSTILE_SECRET;
  if (!secret) return { ok: false, status: 500, error: "config_error" };

  const hostnames = (env.TURNSTILE_HOSTNAMES || "").trim();
  if (!hostnames) return { ok: false, status: 500, error: "config_error" };

  const token = clean(input["cf-turnstile-response"] || input.turnstileToken);
  if (!token || token.length > 2048) {
    return { ok: false, status: 400, error: "verification_required" };
  }

  const form = new URLSearchParams();
  form.set("secret", secret);
  form.set("response", token);
  const ip = request.headers.get("CF-Connecting-IP");
  if (ip) form.set("remoteip", ip);

  let response;
  try {
    response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      signal: typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(10_000) : undefined,
      body: form,
    });
  } catch (error) {
    return { ok: false, status: 502, error: "verification_unavailable" };
  }

  if (!response.ok) return { ok: false, status: 502, error: "verification_unavailable" };

  let data;
  try {
    data = await response.json();
  } catch (error) {
    return { ok: false, status: 502, error: "verification_unavailable" };
  }

  if (!data || data.success !== true) {
    const codes = Array.isArray(data && data["error-codes"]) ? data["error-codes"] : [];
    if (codes.includes("timeout-or-duplicate")) {
      return { ok: false, status: 400, error: "verification_expired" };
    }
    return { ok: false, status: 400, error: "verification_failed" };
  }

  if (isTurnstileTestSecret(secret)) {
    return { ok: true };
  }

  if (!data.hostname || !hostAllowed(data.hostname, hostnames)) {
    return { ok: false, status: 400, error: "verification_failed" };
  }

  if (data.action !== expectedAction) {
    return { ok: false, status: 400, error: "verification_failed" };
  }

  return { ok: true };
}

function isTurnstileTestSecret(secret) {
  return secret === "1x0000000000000000000000000000000AA" || secret === "2x0000000000000000000000000000000AA";
}

export function hostAllowed(host, list) {
  const target = String(host).toLowerCase();
  return String(list)
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean)
    .some((rule) => {
      if (rule === target) return true;
      if (rule.startsWith("*.")) {
        return target.endsWith(rule.slice(1));
      }
      return false;
    });
}

function originAllowed(request, env) {
  if (env.REQUIRE_ORIGIN !== "true") return true;

  const source = request.headers.get("origin") || request.headers.get("referer");
  if (!source) return false;

  let host;
  try {
    host = new URL(source).host;
  } catch (error) {
    return false;
  }

  const allowed = env.ALLOWED_HOSTS || "jamiebenzies.com,www.jamiebenzies.com";
  return hostAllowed(host, allowed);
}

async function storeNewsletter(env, email, sourcePath) {
  if (!env.DB || typeof env.DB.prepare !== "function") {
    return { ok: false };
  }

  try {
    await env.DB.prepare(
      "INSERT INTO newsletter_signups (email, source_path) VALUES (?, ?) ON CONFLICT(email) DO NOTHING",
    )
      .bind(email, sourcePath)
      .run();
    return { ok: true };
  } catch (error) {
    return { ok: false };
  }
}

async function sendEnquiry(env, kind, value, url) {
  if (!env.OWNER_EMAIL || !env.FROM_EMAIL) return { ok: false };

  if (env.EMAIL_DRY_RUN === "true") {
    console.log(`email dry run: ${kind}`);
    return { ok: true, dryRun: true };
  }

  if (!env.EMAIL || typeof env.EMAIL.send !== "function") return { ok: false };

  const isNewsletter = kind === "newsletter";
  const subject = KINDS[kind].subject;
  const text = isNewsletter
    ? `New newsletter signup\n\nEmail: ${value.email}\nPage: ${url.pathname}`
    : `Name: ${value.name}\nEmail: ${value.email}\n\n${value.message || "(No message)"}`;
  const html = isNewsletter
    ? `<p>New newsletter signup</p><p><strong>Email:</strong> ${escapeHtml(value.email)}</p><p><strong>Page:</strong> ${escapeHtml(url.pathname)}</p>`
    : `<p><strong>Name:</strong> ${escapeHtml(value.name)}</p><p><strong>Email:</strong> ${escapeHtml(value.email)}</p><p><strong>Message:</strong></p><p>${escapeHtml(value.message || "(No message)").replace(/\n/g, "<br>")}</p>`;

  try {
    await env.EMAIL.send({
      to: env.OWNER_EMAIL,
      from: env.FROM_EMAIL,
      subject,
      text,
      html,
      replyTo: value.email,
    });
    return { ok: true };
  } catch (error) {
    return { ok: false };
  }
}

function success(wantsJson) {
  const message = CONFIRMATION;
  if (wantsJson) return jsonResponse(200, { ok: true, message });
  return htmlResult(200, "Thank you", message);
}

function fail(wantsJson, status, errorKey) {
  const message = ERROR_MESSAGES[errorKey] || ERROR_MESSAGES.invalid_request;
  if (wantsJson) {
    return jsonResponse(status, { ok: false, message, error: errorKey });
  }
  return htmlResult(status, "Message not sent", message);
}

function jsonResponse(status, body, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      ...extraHeaders,
    },
  });
}

function htmlResult(status, heading, message) {
  const html = `<!doctype html>
<html lang="en-US">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${escapeHtml(heading)} - Jamie Benzies</title>
<link rel="stylesheet" href="/assets/fonts/fonts.css">
<link rel="stylesheet" href="/assets/css/site.css">
</head>
<body>
<main id="main" class="result">
<h1>${escapeHtml(heading)}</h1>
<p>${escapeHtml(message)}</p>
<p><a href="/">Back to home</a></p>
</main>
</body>
</html>`;
  return new Response(html, {
    status,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
  });
}

function clean(value) {
  return typeof value === "string" ? value.replace(/\0/g, "").trim() : "";
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
