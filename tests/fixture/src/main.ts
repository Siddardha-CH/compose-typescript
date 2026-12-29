import { createApp } from "compose-typescript";

export default createApp({
  pages: import.meta.glob("./pages/**/*.ts", { eager: true }),
  i18n: { locales: ["id", "en"] },
  site: {
    name: "Fixture", url: "https://fixture.test", robots: { disallow: ["/drafts/", "/search"] },
    rss: import.meta.env.SSR ? { description: "News", items: [{ path: "/en/about", title: "Feed item" }] } : undefined,
  },
});
