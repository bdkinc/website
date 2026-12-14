export interface VideoEmbedConfig {
  heading?: string;
  url?: string;
  title?: string;
  caption?: string;
  placement?: 'after-hero' | 'before-cta';
}

export interface ParsedVideoEmbed {
  provider: 'youtube' | 'vimeo';
  id: string;
  embedUrl: string;
  watchUrl: string;
  defaultTitle: string;
}

const youtubeHosts = new Set([
  'youtube.com', 'www.youtube.com', 'm.youtube.com',
  'youtube-nocookie.com', 'www.youtube-nocookie.com',
  'youtu.be', 'www.youtu.be',
]);

function startSeconds(value: string | null): number | undefined {
  if (!value) return undefined;
  const parts = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(value);
  const seconds = parts
    ? Number(parts[1] ?? 0) * 3600 + Number(parts[2] ?? 0) * 60 + Number(parts[3] ?? 0)
    : /^\d+$/.test(value) ? Number(value) : NaN;
  return Number.isSafeInteger(seconds) ? seconds : undefined;
}

function parseYouTube({ hostname, pathname, searchParams }: URL): ParsedVideoEmbed | null {
  const short = hostname === 'youtu.be' || hostname === 'www.youtu.be';
  const id = short
    ? /^\/([^/]+)\/?$/.exec(pathname)?.[1]
    : /^\/watch\/?$/.test(pathname)
      ? searchParams.get('v')
      : /^\/(?:embed|shorts|live)\/([^/]+)\/?$/.exec(pathname)?.[1];
  if (!id || !/^[a-zA-Z0-9_-]{11}$/.test(id)) return null;

  const start = startSeconds(searchParams.get('start')) ?? startSeconds(searchParams.get('t'));
  return {
    provider: 'youtube',
    id,
    embedUrl: 'https://www.youtube-nocookie.com/embed/' + id + (start === undefined ? '' : '?start=' + start),
    watchUrl: 'https://www.youtube.com/watch?v=' + id,
    defaultTitle: 'YouTube video',
  };
}

function parseVimeo({ hostname, pathname, searchParams }: URL): ParsedVideoEmbed | null {
  const player = hostname === 'player.vimeo.com';
  const match = player
    ? /^\/video\/(\d+)\/?$/.exec(pathname)
    : /^\/(\d+)(?:\/([a-zA-Z0-9]+))?\/?$/.exec(pathname)
      ?? /^\/(?:channels\/[\w-]+|groups\/[\w-]+\/videos|showcase\/\d+\/video)\/(\d+)\/?$/.exec(pathname);
  if (!match) return null;
  const id = match[1];
  const hash = player ? searchParams.get('h') : match[2];
  if (hash != null && !/^[a-zA-Z0-9]+$/.test(hash)) return null;

  return {
    provider: 'vimeo',
    id,
    embedUrl: 'https://player.vimeo.com/video/' + id + (hash ? '?h=' + hash + '&dnt=1' : '?dnt=1'),
    watchUrl: 'https://vimeo.com/' + id + (hash ? '/' + hash : ''),
    defaultTitle: 'Vimeo video',
  };
}

export function parseVideoEmbedUrl(rawUrl: string): ParsedVideoEmbed | null {
  const value = rawUrl.trim();
  // Require a plain hostname and path before URL normalization can hide credentials or dot segments.
  const path = /^https?:\/\/[a-z0-9.-]+(\/[^?#]*)/i.exec(value)?.[1];
  if (!path || /[\\\s\u0000-\u001f\u007f]/.test(value)) return null;
  const url = URL.parse(value);
  if (!url || path !== url.pathname) return null;
  if (youtubeHosts.has(url.hostname)) return parseYouTube(url);
  if (['vimeo.com', 'www.vimeo.com', 'player.vimeo.com'].includes(url.hostname)) return parseVimeo(url);
  return null;
}
