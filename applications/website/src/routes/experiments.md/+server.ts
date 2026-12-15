import { markdownResponse, renderExperimentsIndexTwin } from '$lib/server/agent-text';

export const prerender = true;

export const GET = () => markdownResponse(renderExperimentsIndexTwin());
