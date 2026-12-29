import { createApp } from "compose-typescript";
import { materialBreakpoints } from "compose-typescript/material";
import { ErrorPage } from "../../shared/article/error-page.ts";
import { MaterialLayout } from "./layout/material-layout.ts";
import { SITE } from "./site.ts";
import { theme, themes } from "./theme.ts";

export default createApp({
  pages: import.meta.glob("./pages/**/*.ts"),
  layout: (page) => MaterialLayout(page),
  error: (_error, retry) => ErrorPage(SITE, retry),
  site: { name: "Compose Material for Compose TypeScript", url: import.meta.env.VITE_SITE_URL, image: "/share/material.png" },
  breakpoints: materialBreakpoints,
  theme,
  themes,
});
