import type { APIRoute } from 'astro';

export const prerender = false;
const startedAt = new Date().toISOString();

export const GET: APIRoute = async () => {
  return new Response(
    JSON.stringify({
      ok: true,
      service: 'bdkinc-web',
      startedAt,
      timestamp: new Date().toISOString(),
    }),
    {
      status: 200,
      headers: {
        'content-type': 'application/json',
        'cache-control': 'no-store',
      },
    }
  );
};
