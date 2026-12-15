import { markdownResponse, renderWritingIndexTwin } from '$lib/server/agent-text';

export const prerender = true;

export const GET = () => markdownResponse(renderWritingIndexTwin(1));
