import { handleApi, withSecurityHeaders } from "./forms.js";

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    if (url.pathname === "/shows" || url.pathname === "/shows/") {
      const target = new URL("/shows-2/", url);
      target.search = url.search;
      return Response.redirect(target.toString(), 301);
    }

    const trailingSlashRedirects = new Map([
      ["/music", "/music/"],
      ["/biography", "/biography/"],
      ["/teaching", "/teaching/"],
      ["/shows-2", "/shows-2/"],
      ["/contact", "/contact/"],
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
