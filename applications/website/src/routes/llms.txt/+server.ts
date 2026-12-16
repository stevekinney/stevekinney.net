import { renderSiteIndex } from '$lib/server/agent-text';

export const prerender = true;

export function GET() {
  return new Response(renderSiteIndex(), {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
}
