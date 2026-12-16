import { renderSiteFullText } from '$lib/server/llms';

export const prerender = true;

export async function GET() {
  return new Response(await renderSiteFullText(), {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
}
