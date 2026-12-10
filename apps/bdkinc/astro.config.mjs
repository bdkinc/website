// @ts-check
import { defineConfig } from 'astro/config';
import path from 'path';
import { fileURLToPath } from 'url';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { getNoindexPaths } from '@bdkinc/content/seo';
import {
  conceptAAliases,
  conceptABlogPaths,
  conceptAContentAliases,
  conceptAPagePaths,
  getPagePaths,
  getReservedAssetPaths,
  getUtilityPaths,
  pagePaths,
  parseRedirects,
} from '@bdkinc/content/routes';
import { matchPath, publicPageUrl, SITE_ORIGIN, slashPagePath } from './src/lib/public-url.ts';

import react from '@astrojs/react';
import stylex from '@stylexjs/unplugin';
import mdx from '@astrojs/mdx';
import tailwindcss from '@tailwindcss/vite';
import sitemap from '@astrojs/sitemap';
import node from '@astrojs/node';
import markdoc from '@astrojs/markdoc';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const { parse } = createRequire(import.meta.resolve('astro'))('devalue');
/** @type {URL | undefined} */
let snapshotUrl;
/** @type {Promise<Set<string>> | undefined} */
let noindexPaths;

const sitemapSnapshot = {
  name: 'sitemap-published-snapshot',
  hooks: {
    /** @param {{ config: import('astro').AstroConfig }} options */
    'astro:config:done': ({ config }) => {
      snapshotUrl = new URL('data-store.json', config.cacheDir);
      noindexPaths = undefined;
    },
  },
};

async function readNoindexPaths() {
  const resolvedSnapshotUrl = snapshotUrl;
  if (!resolvedSnapshotUrl)
    throw new Error('Sitemap content snapshot cacheDir has not been resolved.');
  const store = await readFile(resolvedSnapshotUrl, 'utf8')
    .then((serialized) => parse(serialized))
    .catch((cause) => {
      throw new Error(
        `Cannot read sitemap published content snapshot: ${resolvedSnapshotUrl.href}`,
        { cause }
      );
    });
  /** @param {string} key */
  function collection(key) {
    const entries = store.get(key);
    if (!(entries instanceof Map))
      throw new Error(
        `Sitemap published content snapshot is missing collection: ${key}`
      );
    return entries;
  }
  /** @param {string} collectionKey @param {string} id */
  function entry(collectionKey, id) {
    const value = collection(collectionKey).get(id);
    if (!value)
      throw new Error(
        `Sitemap published content snapshot is missing entry: ${collectionKey}/${id}`
      );
    return value;
  }
  return getNoindexPaths({
    async getCollection(key) {
      return [...collection(key).values()].map((value) => ({
        id: value.id,
        data: value.data,
        body: value.rendered?.html ?? value.body,
      }));
    },
    async getPage(key) {
      return entry('marketingPages', key).data.data;
    },
    async getPageYoastSeo(key) {
      return entry('marketingPages', key).data.yoastSeo;
    },
    async getSettings() {
      return entry('siteSettings', 'site').data;
    },
  }, 'concept-a');
}

// Code-owned utility pages, assets, aliases and always-noindex landing pages aren't sitemap pages.
const sitemapExclusions = new Set([
  ...getUtilityPaths('concept-a'),
  ...getReservedAssetPaths('concept-a'),
  ...Object.keys(conceptAAliases),
  conceptAPagePaths.referral,
  conceptAPagePaths['thanks-for-visiting-bdk'],
]);

const validatedAliases = parseRedirects(
  Object.entries(conceptAAliases).map(([source, target]) => `${source} -> ${target}`),
  [
    ...Object.values(getPagePaths('concept-a')),
    ...Object.values(conceptABlogPaths).filter((path) => path !== undefined),
    ...getUtilityPaths('concept-a'),
  ],
  [],
  getReservedAssetPaths('concept-a')
);
const redirects = Object.fromEntries(
  [...validatedAliases]
    // The exact content aliases verify publication at request time. Contact preserves query parameters.
    .filter(([source]) => source !== pagePaths.contact && !conceptAContentAliases.has(source))
    .map(([source, target]) => [source, slashPagePath(target)])
);

/** @param {import('@astrojs/sitemap').SitemapItem} item */
async function serializeSitemapItem(item) {
  const pathname = matchPath(new URL(item.url).pathname);
  if (sitemapExclusions.has(pathname)) return undefined;
  noindexPaths ??= readNoindexPaths();
  return (await noindexPaths).has(pathname) ? undefined : { ...item, url: publicPageUrl(item.url) };
}

const stylexPlugin = stylex.vite({
  useCSSLayers: {
    before: ['theme', 'base', 'components'],
    after: ['utilities'],
    prefix: 'stylex',
  },
});

// StyleX appends its collected CSS to a stylesheet in every build output, which would
// duplicate it into the page CSS from the ssr/prerender builds. Emit only from the
// client build: it runs last, has no CSS asset of its own, and writes the complete
// assets/stylex.css linked by Layout.astro.
/** @param {Function} hook */
function inClientBuildOnly(hook) {
  /** @this {any} @param {any[]} args */
  return function (...args) {
    if (this.environment?.name === 'client') return hook.apply(this, args);
  };
}

// https://astro.build/config
// Static by default; Node adapter kept for contact SSR/actions and API routes.
export default defineConfig({
  site: SITE_ORIGIN,
  security: {
    // Trust forwarded HTTPS only for the public hosts behind the private Traefik backend.
    allowedDomains: [
      { hostname: 'www.bdkinc.com', protocol: 'https' },
      { hostname: 'bdkinc.com', protocol: 'https' },
      { hostname: 'a.concept.bdkcloud.com', protocol: 'https' },
    ],
  },
  output: 'static',
  // Developer-owned aliases from editorial/concept-a-routes.json.
  redirects,
  adapter: node({
    mode: 'standalone',
  }),
  integrations: [
    react({ compiler: true }),
    mdx(),
    sitemapSnapshot,
    sitemap({ serialize: serializeSitemapItem }),
    markdoc(),
  ],

  vite: {
    // Client-only islands, compiler transforms and transitions can escape startup scanning.
    // Preoptimize their imports so late discovery does not invalidate active module URLs.
    optimizeDeps: {
      include: [
        'react/compiler-runtime',
        'react-icons/pi',
        'astro/virtual-modules/transitions.js',
        'astro/virtual-modules/transitions-router.js',
        'astro/virtual-modules/transitions-types.js',
        'astro/virtual-modules/transitions-events.js',
        'astro/virtual-modules/transitions-swap-functions.js',
      ],
    },
    plugins: [
      {
        ...stylexPlugin,
        generateBundle: inClientBuildOnly(stylexPlugin.generateBundle),
        writeBundle: inClientBuildOnly(stylexPlugin.writeBundle),
      },
      tailwindcss(),
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, './src'),
      },
    },
  },
});
