import { handleApi, withSecurityHeaders } from "./forms.js";

const PREVIEW_HEADERS = { "X-Robots-Tag": "noindex" };

const TRAILING_SLASH_REDIRECTS = new Map([
  ["/index.html", "/"],
  ["/music", "/music/"],
  ["/music/index.html", "/music/"],
  ["/biography", "/biography/"],
  ["/biography/index.html", "/biography/"],
  ["/teaching", "/teaching/"],
  ["/teaching/index.html", "/teaching/"],
  ["/shows", "/shows/"],
  ["/shows/index.html", "/shows/"],
  ["/contact", "/contact/"],
  ["/contact/index.html", "/contact/"],
  ["/privacy", "/privacy/"],
  ["/privacy/index.html", "/privacy/"],
]);

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const isPreview = url.hostname.endsWith(".workers.dev");
    const extraHeaders = isPreview ? PREVIEW_HEADERS : {};

    if (url.hostname === "www.jamiebenzies.com") {
      const target = new URL("https://jamiebenzies.com");
      target.pathname = url.pathname;
      target.search = url.search;
      return redirect(target.toString(), 301, extraHeaders);
    }

    if (url.protocol === "http:") {
      const target = new URL(request.url);
      target.protocol = "https:";
      const status = request.method === "GET" || request.method === "HEAD" ? 301 : 308;
      return redirect(target.toString(), status, extraHeaders);
    }

    if (isPreview && url.pathname === "/robots.txt") {
      return withSecurityHeaders(
        new Response("User-agent: *\nDisallow: /\n", {
          headers: {
            "content-type": "text/plain; charset=utf-8",
            "cache-control": "public, max-age=0, must-revalidate",
          },
        }),
        extraHeaders,
      );
    }

    if (url.pathname === "/shows-2" || url.pathname === "/shows-2/") {
      const target = new URL("/shows/", url);
      target.search = url.search;
      return redirect(target.toString(), 301, extraHeaders);
    }

    const redirectPath = TRAILING_SLASH_REDIRECTS.get(url.pathname);
    if (redirectPath) {
      const target = new URL(redirectPath, url);
      target.search = url.search;
      return redirect(target.toString(), 301, extraHeaders);
    }

    if (url.pathname.startsWith("/api/")) {
      return withSecurityHeaders(await handleApi(request, env, url), extraHeaders);
    }

    const response = await env.ASSETS.fetch(request);
    return withSecurityHeaders(response, extraHeaders);
  },
};

function redirect(location, status, extraHeaders = {}) {
  return withSecurityHeaders(
    new Response(null, { status, headers: { Location: location } }),
    extraHeaders,
  );
}
