#!/usr/bin/env node
/**
 * Migrate hotlinked legacy GoDaddy upload URLs (`https://[www.]bdkinc.com/wp-content/uploads/...`)
 * before DNS cutover so Team, Community, and blog imagery never 404.
 *
 * Zero external dependencies — uses built-in Node APIs only.
 *
 * Modes:
 *   --target=local (default)
 *     Downloads each unique image referenced by active editorial JSON catalogs into
 *     `apps/bdkinc/public/images/legacy/<relpath>` and rewrites the JSON defaults to
 *     `/images/legacy/<relpath>`. Also writes a URL map to `.local/legacy-media-map.json`.
 *
 *   --target=wp
 *     Scans both editorial JSON catalogs and live WordPress records (`marketing-pages`,
 *     `site-settings`, `posts`, `services`, `partners`, `locations`), uploads each unique
 *     image to the WordPress Media Library (`/wp-json/wp/v2/media`), rewrites collection
 *     records directly, and stages updated `bdk_data` on published fixed pages as working
 *     drafts (ready to preview and publish in wp-admin).
 *
 * Options:
 *   --dry-run                List every legacy URL found without downloading or writing.
 *   --all-catalogs           Include retired catalogs (concept-a-hosting, concept-a-watsonx).
 *   --source-dir <dir>       Read files from an offline GoDaddy `wp-content/uploads` backup
 *                            directory instead of fetching over HTTPS from bdkinc.com.
 *   --force                  Re-download / re-upload even if already present in target/manifest.
 *   --credentials <file>     Override credentials JSON for `--target=wp` (defaults to
 *                            `apps/wp-cms/scripts/.local/credentials.json` or WP_* env vars).
 */
import { mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../../..');
const editorialDir = path.join(repoRoot, 'packages/content/editorial/data');
const localAssetRoot = path.join(repoRoot, 'apps/bdkinc/public/images/legacy');
const manifestPath = path.join(__dirname, '.local/legacy-media-map.json');

const RETIRED_CATALOGS = new Set([
  'concept-a-hosting.json',
  'concept-a-ibm-solutions.json',
  'concept-a-ibm-storage.json',
  'concept-a-watsonx.json',
]);

const LEGACY_URL_RE = /https?:\/\/(?:www\.)?bdkinc\.com\/wp-content\/uploads\/([^\s"'<>\\?#]+)/gi;

const MIME_BY_EXT = new Map([
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
  ['.png', 'image/png'],
  ['.gif', 'image/gif'],
  ['.webp', 'image/webp'],
  ['.svg', 'image/svg+xml'],
  ['.avif', 'image/avif'],
  ['.pdf', 'application/pdf'],
]);

function parseArgs(argv) {
  const args = {
    target: 'local',
    dryRun: false,
    allCatalogs: false,
    force: false,
    sourceDir: null,
    credentialsFile: null,
  };
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token === '--dry-run') args.dryRun = true;
    else if (token === '--all-catalogs') args.allCatalogs = true;
    else if (token === '--force') args.force = true;
    else if (token.startsWith('--target=')) args.target = token.slice('--target='.length);
    else if (token === '--target' && argv[i + 1]) args.target = argv[++i];
    else if (token.startsWith('--source-dir=')) args.sourceDir = token.slice('--source-dir='.length);
    else if (token === '--source-dir' && argv[i + 1]) args.sourceDir = argv[++i];
    else if (token.startsWith('--credentials=')) args.credentialsFile = token.slice('--credentials='.length);
    else if (token === '--credentials' && argv[i + 1]) args.credentialsFile = argv[++i];
    else if (token === '--help' || token === '-h') {
      console.log(
        'Usage: node scripts/migrate-legacy-media.mjs [--target=local|wp] [--dry-run] [--all-catalogs] [--source-dir <dir>] [--force] [--credentials <file>]'
      );
      process.exit(0);
    } else {
      throw new Error(`Unknown argument: ${token}`);
    }
  }
  if (args.target !== 'local' && args.target !== 'wp') {
    throw new Error(`Invalid --target "${args.target}"; expected "local" or "wp".`);
  }
  return args;
}

function sanitizeRelPath(rawRelPath) {
  let decoded = rawRelPath;
  try {
    decoded = decodeURIComponent(rawRelPath);
  } catch {
    // Keep raw if not valid percent-encoding; validation below rejects unsafe chars.
  }
  const normalized = decoded.replace(/^\/+/, '');
  const segments = normalized.split('/');
  if (
    !normalized ||
    segments.some((part) => !part || part === '.' || part === '..' || /[\\\x00-\x1f]/.test(part))
  ) {
    throw new Error(`Unsafe legacy upload path: ${rawRelPath}`);
  }
  return segments.join('/');
}

function extractLegacyUrls(text) {
  const found = [];
  for (const match of text.matchAll(LEGACY_URL_RE)) {
    const url = match[0];
    const relPath = sanitizeRelPath(match[1]);
    found.push({ url, relPath });
  }
  return found;
}

function replaceUrlsDeep(value, replacements) {
  if (typeof value === 'string') {
    let next = value;
    for (const [oldUrl, newUrl] of replacements) {
      if (next.includes(oldUrl)) next = next.split(oldUrl).join(newUrl);
    }
    return next;
  }
  if (Array.isArray(value)) return value.map((item) => replaceUrlsDeep(item, replacements));
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, replaceUrlsDeep(v, replacements)])
    );
  }
  return value;
}

async function fileExists(filePath) {
  try {
    const info = await stat(filePath);
    return info.isFile() && info.size > 0;
  } catch {
    return false;
  }
}

async function loadManifest() {
  try {
    return JSON.parse(await readFile(manifestPath, 'utf8'));
  } catch {
    return { local: {}, wp: {} };
  }
}

async function saveManifest(manifest) {
  await mkdir(path.dirname(manifestPath), { recursive: true });
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
}

async function readAssetBytes(url, relPath, sourceDir) {
  if (sourceDir) {
    const candidate = path.resolve(sourceDir, ...relPath.split('/'));
    const rootResolved = path.resolve(sourceDir);
    if (!candidate.startsWith(`${rootResolved}${path.sep}`)) {
      throw new Error(`Source path escapes --source-dir: ${relPath}`);
    }
    const buffer = await readFile(candidate);
    const ext = path.extname(relPath).toLowerCase();
    return {
      buffer,
      contentType: MIME_BY_EXT.get(ext) ?? 'application/octet-stream',
    };
  }
  const response = await fetch(url, {
    redirect: 'follow',
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} fetching ${url}`);
  }
  const contentType = (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  if (contentType && !contentType.startsWith('image/') && contentType !== 'application/pdf') {
    throw new Error(`Unexpected content-type "${contentType}" for ${url}`);
  }
  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.length === 0) {
    throw new Error(`Empty response body for ${url}`);
  }
  const ext = path.extname(relPath).toLowerCase();
  return {
    buffer,
    contentType: contentType || MIME_BY_EXT.get(ext) || 'application/octet-stream',
  };
}

async function loadWpCredentials(credentialsFile) {
  if (
    !credentialsFile &&
    process.env.WORDPRESS_URL &&
    process.env.WORDPRESS_USERNAME &&
    process.env.WORDPRESS_APPLICATION_PASSWORD
  ) {
    return {
      url: process.env.WORDPRESS_URL,
      username: process.env.WORDPRESS_USERNAME,
      applicationPassword: process.env.WORDPRESS_APPLICATION_PASSWORD,
    };
  }
  const file = credentialsFile
    ? path.resolve(credentialsFile)
    : path.join(__dirname, '.local/credentials.json');
  return JSON.parse(await readFile(file, 'utf8'));
}

function createWpClient(creds) {
  const origin = new URL(creds.url);
  if (
    origin.protocol !== 'https:' &&
    !['localhost', '127.0.0.1', '[::1]'].includes(origin.hostname)
  ) {
    throw new Error('Remote WordPress credentials require HTTPS.');
  }
  const base = `${origin.href.replace(/\/$/, '')}/wp-json/wp/v2/`;
  const auth = `Basic ${Buffer.from(`${creds.username}:${creds.applicationPassword}`).toString('base64')}`;

  async function requestJson(endpoint, method = 'GET', body) {
    const response = await fetch(new URL(endpoint, base), {
      method,
      headers: {
        Authorization: auth,
        Accept: 'application/json',
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      redirect: 'error',
      signal: AbortSignal.timeout(30000),
    });
    if (!response.ok) {
      const err = await response.json().catch(() => ({}));
      const detail = err.message ? `: ${err.message}` : '';
      throw new Error(`WP ${method} ${endpoint}: HTTP ${response.status} (${err.code ?? 'unknown'}${detail})`);
    }
    return { response, data: await response.json() };
  }

  async function listAll(endpoint) {
    const records = [];
    let totalPages = 1;
    for (let page = 1; page <= totalPages; page++) {
      const { response, data } = await requestJson(
        `${endpoint}?per_page=100&page=${page}&status=publish,draft,pending,private,future&context=edit`
      );
      totalPages = Number(response.headers.get('X-WP-TotalPages') || '1');
      records.push(...data);
    }
    return records;
  }

  async function uploadMedia(filename, buffer, contentType) {
    const safeName = filename.replace(/["\\\r\n]/g, '_');
    const response = await fetch(new URL('media', base), {
      method: 'POST',
      headers: {
        Authorization: auth,
        Accept: 'application/json',
        'Content-Type': contentType,
        'Content-Disposition': `attachment; filename="${safeName}"`,
      },
      body: buffer,
      redirect: 'error',
      signal: AbortSignal.timeout(60000),
    });
    if (!response.ok) {
      const err = await response.json().catch(() => ({}));
      throw new Error(`WP upload ${safeName}: HTTP ${response.status} (${err.code ?? 'unknown'})`);
    }
    return response.json();
  }

  return { requestJson, listAll, uploadMedia };
}

async function scanEditorialCatalogs(allCatalogs) {
  const files = (await readdir(editorialDir))
    .filter((file) => file.endsWith('.json') && (allCatalogs || !RETIRED_CATALOGS.has(file)))
    .sort();
  const matchesByFile = new Map();
  const uniqueUrls = new Map();
  for (const file of files) {
    const fullPath = path.join(editorialDir, file);
    const raw = await readFile(fullPath, 'utf8');
    const urls = extractLegacyUrls(raw);
    if (urls.length > 0) {
      matchesByFile.set(fullPath, { file, raw, urls });
      for (const { url, relPath } of urls) {
        uniqueUrls.set(url, relPath);
      }
    }
  }
  return { matchesByFile, uniqueUrls };
}

async function runLocalMode(args, manifest) {
  const { matchesByFile, uniqueUrls } = await scanEditorialCatalogs(args.allCatalogs);
  console.log(
    `Found ${uniqueUrls.size} unique legacy upload URLs across ${matchesByFile.size} editorial catalog(s):`
  );
  for (const { file, urls } of matchesByFile.values()) {
    console.log(`  - ${file}: ${urls.length} reference(s)`);
  }
  if (uniqueUrls.size === 0) return;

  if (args.dryRun) {
    for (const [url, relPath] of uniqueUrls) {
      console.log(`  [dry-run] ${url} -> /images/legacy/${relPath}`);
    }
    return;
  }

  const replacements = new Map();
  let downloaded = 0;
  let skipped = 0;

  for (const [url, relPath] of uniqueUrls) {
    const destFile = path.join(localAssetRoot, ...relPath.split('/'));
    const publicPath = `/images/legacy/${relPath}`;
    if (!args.force && (await fileExists(destFile))) {
      skipped++;
    } else {
      const { buffer } = await readAssetBytes(url, relPath, args.sourceDir);
      await mkdir(path.dirname(destFile), { recursive: true });
      await writeFile(destFile, buffer);
      manifest.local[url] = {
        publicPath,
        localFile: path.relative(repoRoot, destFile).replace(/\\/g, '/'),
        bytes: buffer.length,
        migratedAt: new Date().toISOString(),
      };
      downloaded++;
      console.log(`  saved ${publicPath} (${buffer.length} bytes)`);
    }
    replacements.set(url, publicPath);
  }

  for (const [fullPath, { file, raw }] of matchesByFile) {
    const parsed = JSON.parse(raw);
    const updated = replaceUrlsDeep(parsed, replacements);
    await writeFile(fullPath, `${JSON.stringify(updated, null, 2)}\n`, 'utf8');
    console.log(`  updated packages/content/editorial/data/${file}`);
  }

  await saveManifest(manifest);
  console.log(
    `\nDone (local mode): ${downloaded} downloaded, ${skipped} already present, ${matchesByFile.size} catalog file(s) updated.`
  );
  console.log(
    'Note: If these pages are already seeded in WordPress, either run `--target=wp` against the CMS or update existing WP records so live CMS copy no longer references bdkinc.com/wp-content/uploads/.'
  );
}

async function runWpMode(args, manifest) {
  const creds = await loadWpCredentials(args.credentialsFile);
  console.log(`Target WordPress: ${creds.url} (user: ${creds.username})`);
  const wp = createWpClient(creds);
  try {
    const { data: me } = await wp.requestJson('users/me?context=edit');
    console.log(`Authenticated as ${me.name || me.slug} (roles: ${(me.roles || []).join(', ') || 'unknown'})`);
  } catch (error) {
    throw new Error(
      `WordPress authentication failed for ${creds.url} as "${creds.username}". ` +
        `Make sure WORDPRESS_APPLICATION_PASSWORD is a WordPress Application Password (Users → Profile → Application Passwords), not the normal login password. (${error.message})`
    );
  }
  const endpoints = ['marketing-pages', 'site-settings', 'posts', 'services', 'partners', 'locations'];

  const wpRecordsByEndpoint = new Map();
  const uniqueUrls = new Map();

  for (const endpoint of endpoints) {
    const records = await wp.listAll(endpoint);
    const affected = [];
    for (const record of records) {
      const serialized = JSON.stringify({
        bdk_data: record.bdk_data,
        content: record.content?.raw ?? record.content?.rendered ?? '',
      });
      const urls = extractLegacyUrls(serialized);
      if (urls.length > 0) {
        affected.push({ record, urls });
        for (const { url, relPath } of urls) {
          uniqueUrls.set(url, relPath);
        }
      }
    }
    if (affected.length > 0) {
      wpRecordsByEndpoint.set(endpoint, affected);
    }
  }

  console.log(`Found ${uniqueUrls.size} unique legacy upload URLs in WordPress records:`);
  for (const [endpoint, affected] of wpRecordsByEndpoint) {
    console.log(`  - ${endpoint}: ${affected.length} record(s)`);
  }
  if (uniqueUrls.size === 0) return;

  if (args.dryRun) {
    for (const [url] of uniqueUrls) {
      console.log(`  [dry-run] ${url}`);
    }
    return;
  }

  const targetOrigin = new URL(creds.url).origin;
  manifest.wpByOrigin ??= {};
  manifest.wpByOrigin[targetOrigin] ??= {};
  const originManifest = manifest.wpByOrigin[targetOrigin];

  const replacements = new Map();
  let uploaded = 0;
  let reused = 0;

  for (const [url, relPath] of uniqueUrls) {
    const existing = originManifest[url];
    let matchesTargetOrigin = false;
    if (existing?.sourceUrl) {
      try {
        matchesTargetOrigin = new URL(existing.sourceUrl).origin === targetOrigin;
      } catch {
        matchesTargetOrigin = false;
      }
    }
    if (!args.force && matchesTargetOrigin) {
      replacements.set(url, existing.sourceUrl);
      reused++;
      continue;
    }
    const { buffer, contentType } = await readAssetBytes(url, relPath, args.sourceDir);
    const filename = path.basename(relPath);
    const media = await wp.uploadMedia(filename, buffer, contentType);
    const sourceUrl = media.source_url;
    if (!sourceUrl) throw new Error(`WordPress media upload returned no source_url for ${url}`);
    originManifest[url] = {
      attachmentId: media.id,
      sourceUrl,
      bytes: buffer.length,
      migratedAt: new Date().toISOString(),
    };
    replacements.set(url, sourceUrl);
    uploaded++;
    await saveManifest(manifest);
    console.log(`  uploaded #${media.id} ${filename} -> ${sourceUrl}`);
  }

  const stagedFixedPages = [];
  for (const [endpoint, affected] of wpRecordsByEndpoint) {
    for (const { record } of affected) {
      const payload = {};
      if (record.bdk_data) {
        const nextData = replaceUrlsDeep(record.bdk_data, replacements);
        if (JSON.stringify(nextData) !== JSON.stringify(record.bdk_data)) {
          payload.bdk_data = nextData;
        }
      }
      if (endpoint === 'posts' && typeof record.content?.raw === 'string') {
        const nextContent = replaceUrlsDeep(record.content.raw, replacements);
        if (nextContent !== record.content.raw) {
          payload.content = nextContent;
        }
      }
      if (Object.keys(payload).length === 0) continue;
      await wp.requestJson(`${endpoint}/${record.id}`, 'POST', payload);
      if ((endpoint === 'marketing-pages' || endpoint === 'site-settings') && record.status === 'publish') {
        stagedFixedPages.push(`${endpoint}/${record.slug} (#${record.id})`);
      }
      console.log(`  updated ${endpoint}/${record.slug} (#${record.id})`);
    }
  }

  console.log(`\nDone (wp mode): ${uploaded} uploaded, ${reused} reused from manifest.`);
  if (stagedFixedPages.length > 0) {
    console.log(
      'Published fixed pages updated as working drafts (preview and click "Publish now" in wp-admin):'
    );
    for (const item of stagedFixedPages) console.log(`  - ${item}`);
  }
}

const args = parseArgs(process.argv.slice(2));
const manifest = await loadManifest();
if (args.target === 'local') {
  await runLocalMode(args, manifest);
} else {
  await runWpMode(args, manifest);
}
