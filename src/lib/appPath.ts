/**
 * The app's addresses. The landing page is `/`, a signed-in person's pages
 * start at `/overview`, and the demo shows the same pages under `/demo`
 * (`/demo/overview`). Middleware serves `/demo/plan` with the page at `/plan`,
 * so inside the app a page is always known by its plain address. Pure; tested
 * in scripts/test-app-path.ts.
 */

/** The app's first page. */
export const HOME_PATH = "/overview";

/** Where the demo starts; its pages sit under it. */
export const DEMO_PATH = "/demo";

/** Whether an address is one of the demo's pages. `/demo` alone isn't: it only leads into the demo. */
export const isDemoPage = (pathname: string): boolean => pathname.startsWith(`${DEMO_PATH}/`);

/** A page's plain address: `/demo/plan` becomes `/plan`, anything else stays as it is. */
export const withoutDemo = (pathname: string): string => (isDemoPage(pathname) ? pathname.slice(DEMO_PATH.length) : pathname);

/** The demo's address for a page: `/plan?tab=sips` becomes `/demo/plan?tab=sips`. */
export const inDemo = (href: string): string => `${DEMO_PATH}${href}`;
