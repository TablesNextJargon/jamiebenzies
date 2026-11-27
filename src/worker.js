import { handleApi, withSecurityHeaders } from "./forms.js";

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    if (url.hostname === "www.jamiebenzies.com") {
      const target = new URL(url.pathname + url.search, "https://jamiebenzies.com");
      return Response.redirect(target.toString(), 301);
    }

    if (url.pathname === "/shows-2" || url.pathname === "/shows-2/") {
      const target = new URL("/shows/", url);
      target.search = url.search;
      return Response.redirect(target.toString(), 301);
    }

    const trailingSlashRedirects = new Map([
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
    ]);
    const redirectPath = trailingSlashRedirects.get(url.pathname);
    if (redirectPath) {
      const target = new URL(redirectPath, url);
      target.search = url.search;
      return Response.redirect(target.toString(), 301);
    }

    if (url.pathname.startsWith("/api/")) {
      return handleApi(request, env, url);
    }

    const response = await env.ASSETS.fetch(request);
    return withSecurityHeaders(response);
  },
};
