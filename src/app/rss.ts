import { isLocalDate } from "../date/local-date.ts";
import { escapeHtml } from "../host/server.ts";
import { absoluteUrl, type SiteConfig } from "./head.ts";

/** One link for the whole site. It stays in the head when the page changes. */
export const rssLink = (site: SiteConfig): string =>
  `<link rel="alternate" type="application/rss+xml" title="${escapeHtml(site.name)}" href="${escapeHtml(absoluteUrl(site, "/rss.xml"))}">`;

/** A time needs a zone, or the same post gets a different date on another build machine. */
const publicationDate = (value: string, path: string): string => {
  const date = new Date(value);
  const time = value.slice(10);
  if (!isLocalDate(value.slice(0, 10)) || (time && !/^T.*(Z|[+-]\d\d:\d\d)$/.test(time)) || Number.isNaN(date.getTime())) {
    throw new Error(`Use a day or an ISO timestamp with a time zone in site.rss.items for ${path}. Got ${JSON.stringify(value)}.`);
  }
  return date.toUTCString();
};

export const renderRss = (site: SiteConfig, rss: NonNullable<SiteConfig["rss"]>): string => {
  const items = rss.items.map(({ path, title, description, published }) => {
    if (!path.startsWith("/") || /\s/.test(path)) {
      throw new Error(`Each path in site.rss.items must start with "/" and contain no whitespace. Got ${JSON.stringify(path)}.`);
    }
    const url = escapeHtml(absoluteUrl(site, path));
    return `<item><title>${escapeHtml(title)}</title><link>${url}</link><guid>${url}</guid>` +
      (description ? `<description>${escapeHtml(description)}</description>` : "") +
      (published === undefined ? "" : `<pubDate>${publicationDate(published, path)}</pubDate>`) + "</item>";
  });
  return `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0"><channel>\n` +
    `<title>${escapeHtml(site.name)}</title><link>${escapeHtml(absoluteUrl(site, "/"))}</link>` +
    `<description>${escapeHtml(rss.description)}</description>\n${items.join("\n")}\n</channel></rss>\n`;
};
