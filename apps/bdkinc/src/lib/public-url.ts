import { blogPublicPath, conceptAPagePaths, pagePaths } from '@bdkinc/content/routes';

export const SITE_ORIGIN = 'https://bdkinc.com';

export function matchPath(pathname: string): string {
  return pathname.replace(/\/+$/, '') || '/';
}

/**
 * Route-match path and `#fragment` of an internal link: a site-relative href, or an absolute
 * URL on bdkinc.com / www.bdkinc.com / a supplied same-site host. External URLs return
 * undefined so they never match site pages. Only for comparison; render the original href.
 * `basePath` is the current page, so fragment-only hrefs (`#details`) resolve to it.
 */
export function internalHrefParts(
  href: string,
  sameSiteHosts: readonly (string | undefined)[] = [],
  basePath = '/'
): { path: string; hash: string } | undefined {
  let url: URL;
  try {
    url = new URL(href.trim(), new URL(basePath, SITE_ORIGIN));
  } catch {
    return undefined;
  }
  const hosts = new Set(['bdkinc.com', 'www.bdkinc.com']);
  for (const host of sameSiteHosts) if (host) hosts.add(host.toLowerCase());
  if (!/^https?:$/.test(url.protocol) || !hosts.has(url.hostname))
    return undefined;
  return { path: matchPath(url.pathname), hash: url.hash };
}

export function slashPagePath(pathname: string): string {
  const path = matchPath(pathname);
  return path === '/' ? path : `${path}/`;
}

/** Format a public page URL, not a route match, media URL, or signed preview path. */
export function publicPageUrl(pathOrUrl: string, origin = SITE_ORIGIN): string {
  const url = new URL(pathOrUrl, origin);
  if (url.hostname === 'bdkinc.com' || url.hostname === 'www.bdkinc.com') {
    const canonical = new URL(SITE_ORIGIN);
    canonical.pathname = slashPagePath(url.pathname);
    canonical.search = url.search;
    canonical.hash = url.hash;
    return canonical.href;
  }
  return url.href;
}

export const contactHref = slashPagePath(conceptAPagePaths.contact);

export function isContactPath(pathname: string): boolean {
  const path = matchPath(pathname).toLowerCase();
  return path === conceptAPagePaths.contact || path === pagePaths.contact;
}

const fixedPaths: Readonly<Record<string, string>> = conceptAPagePaths;

export function serviceHref(slug: string): string {
  const legacyPath = `/services/${slug}`;
  const path = fixedPaths[`service-${slug}`];
  return path && path !== legacyPath
    ? slashPagePath(path)
    : legacyPath;
}

export function blogPostHref(slug: string): string {
  const path = blogPublicPath(slug, 'concept-a');
  return path.startsWith('/blog/') ? path : slashPagePath(path);
}

export function rootServiceSlug(path: string): string | undefined {
  return Object.entries(fixedPaths)
    .find(([key, value]) =>
      key.startsWith('service-') && value === path && !value.startsWith('/services/')
    )
    ?.[0].slice('service-'.length);
}
