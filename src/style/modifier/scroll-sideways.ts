/** Marks what horizontalScroll() is on. */
export const SCROLLS_SIDEWAYS = "data-k-scroll-x";

/**
 * It is as wide as what is in it, up to the room that there is, like in Compose. CSS alone would let it grow with its content, and then
 * there is nothing to scroll. The same goes for what stands between it and a Box, whose only column would grow too. Weaker than any
 * modifier, so widthIn() keeps its meaning.
 */
export const SIDEWAYS_CSS = [
  `[${SCROLLS_SIDEWAYS}]{max-width:100%}`,
  `.k-box>:has([${SCROLLS_SIDEWAYS}]){min-width:0}`,
];
