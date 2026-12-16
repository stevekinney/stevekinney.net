import { markdownResponse, renderCoursesIndexTwin } from '$lib/server/agent-text';

export const prerender = true;

export const GET = () => markdownResponse(renderCoursesIndexTwin());
