import { BasicPagination, CompositionLocalProvider, key, Modifier, pageSlots, widgetCss, type ModifierChain, type PageSlot, type PageStep, type WithModifier } from "../../framework.ts";
import { lookFor, provideLooks } from "../look/customize.ts";
import { LocalItems, pageItemWidth, PaginationItem, type PaginationItemDefaults } from "./pagination-item.ts";

export type { PageStep } from "../../framework.ts";
/** Says for people who cannot see it what a number or an arrow does. */
export type PageLabel = (to: number | PageStep, isSelected: boolean) => string;
const ENGLISH: PageLabel = (to, isSelected) => (typeof to === "number" ? `${isSelected ? "" : "Go to "}page ${to}` : `Go to ${to} page`);

/** What the items look like can be said here for all of them. */
export interface PaginationDefaults extends PaginationItemDefaults {
  /** Numbers on both sides of the open page. By default one, or none when the row is narrow. */
  siblingCount?: number;
  /** How many there are at both ends. Default: 1 */
  boundaryCount?: number;
  /** An arrow to the first page. */
  showFirstButton?: boolean;
  /** An arrow to the last page. */
  showLastButton?: boolean;
  /** No arrow to the page before. */
  hidePrevButton?: boolean;
  /** No arrow to the next page. */
  hideNextButton?: boolean;
  /** Default: "Go to page 3", "page 3" for the one that is open, and "Go to next page" */
  pageLabel?: PageLabel;
}
declare module "../look/customize.ts" {
  interface MaterialComponents { pagination: PaginationDefaults }
}
export interface PaginationProps extends WithModifier, PaginationDefaults {
  /** The page that is open. The first one is 1. */
  page: number;
  /** How many pages there are. `pageCountOf(items, pageSize)` works it out. */
  count: number;
  /** For pages that are not in the address. Not called when there are links. */
  onPageChange?: (page: number) => void;
  /** Address per page. Makes every number a real link, which also works in a new tab and before the script has loaded. */
  hrefFor?: (page: number) => string;
  /** false switches all of it off, e.g. while a page is loading. */
  enabled?: boolean;
  /** Its name for screen readers. Default: "pagination navigation" */
  contentDescription?: string;
}
export type PaginationPlace = number | PageStep | "gap";

const LIST = Modifier.css({ "flex-wrap": "wrap", padding: "0", margin: "0", "list-style": "none" });
const NARROW = Modifier.attr("data-m-page-only", "narrow");
const WIDE = Modifier.attr("data-m-page-only", "wide");

// Keep the links and the open page in one list, also before the script loads.
const responsiveList = (slots: PageSlot[], arrows: number, size: PaginationDefaults["size"]): ModifierChain => {
  const minimum = (slots.length + arrows) * pageItemWidth(size);
  // The minimum fits two digits. Inline size containment hides the rest from a centered parent.
  const extra = slots.reduce<number>((sum, slot) => sum + (typeof slot === "number" ? Math.max(0, String(slot).length - 2) : 0), 0);
  // Round up so a fractional character width cannot put the list just below its own breakpoint.
  const width = extra ? `round(up, ${minimum}px + ${extra}ch, 1px)` : `${minimum}px`;
  const id = extra ? `${minimum}-${extra}` : String(minimum);
  const list = `[data-m-pages="${id}"]`;
  widgetCss(`material-pages-${id}`, [
    `${list}>[data-m-page-only=narrow]{display:none}`,
    `@container m-pages (width < ${width}){${list}>[data-m-page-only=wide]{display:none}${list}>[data-m-page-only=narrow]{display:list-item}}`,
  ])();
  return LIST.css({ container: "m-pages / inline-size", width, "max-width": "100%" }).attr("data-m-pages", id);
};

/**
 * The pages of a list: `Pagination({ page: page.value, count: 10, onPageChange: (next) => { page.value = next; } })`. With content it
 * draws every place itself, for other icons for example:
 *
 *   Pagination({ page, count: 10, hrefFor }, (to) => PaginationItem({ to }, to === "next" ? () => Typography("Next") : undefined));
 */
export const Pagination = (props: PaginationProps, content: (to: PaginationPlace) => void = (to) => PaginationItem({ to })): void => {
  const p = { ...props, ...lookFor("pagination", props) };
  const { page, count, enabled = true, pageLabel = ENGLISH, variant, shape, size, color, disableRipple, textStyle, contentPadding, colors, parts } = p;
  const pageCount = Math.max(1, count);
  const open = Math.min(pageCount, Math.max(1, page));
  const boundaries = p.boundaryCount ?? 1;
  const slots = pageSlots(open, pageCount, p.siblingCount, boundaries);
  const compact = p.siblingCount === undefined ? pageSlots(open, pageCount, 0, boundaries) : slots;
  const narrow = compact.length < slots.length ? compact : undefined;
  const arrows = [p.showFirstButton, !p.hidePrevButton, !p.hideNextButton, p.showLastButton].filter(Boolean).length;
  const place = (to: PaginationPlace, name: string | number = to, itemModifier?: ModifierChain) => key(name, () => {
    CompositionLocalProvider([LocalItems.provides({ page: open, enabled, labelOf: pageLabel, itemModifier })], () => content(to));
  });
  BasicPagination({
    label: p.contentDescription ?? "pagination navigation", page: open, pageCount, onPageChange: p.onPageChange, hrefFor: p.hrefFor, enabled,
    modifier: narrow ? Modifier.css({ "min-width": "0", "max-width": "100%" }).overrideWith(p.modifier) : p.modifier,
    listModifier: narrow ? responsiveList(slots, arrows, size) : LIST,
  }, () => provideLooks({ paginationItem: { variant, shape, size, color, disableRipple, textStyle, contentPadding, colors, parts } }, () => {
    if (p.showFirstButton) place("first");
    if (!p.hidePrevButton) place("previous");
    slots.forEach((slot, i) => {
      // When numbers disappear, a new gap may be needed next to either end.
      if (i === boundaries && narrow?.[i] === "gap" && slot !== "gap") place("gap", "start gap", NARROW);
      place(slot, slot === "gap" ? `gap ${i}` : slot, narrow && !narrow.includes(slot) ? WIDE : undefined);
      if (i === slots.length - boundaries - 1 && narrow?.at(-boundaries - 1) === "gap" && slot !== "gap") place("gap", "end gap", NARROW);
    });
    if (!p.hideNextButton) place("next");
    if (p.showLastButton) place("last");
  }));
};
