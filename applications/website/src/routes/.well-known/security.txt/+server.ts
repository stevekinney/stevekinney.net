import { securityTxtResponse } from '$lib/server/security-txt';

export const prerender = true;

export const GET = () => securityTxtResponse();
