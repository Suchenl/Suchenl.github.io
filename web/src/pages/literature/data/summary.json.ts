import type { APIRoute } from 'astro';
import { summaryJson } from '../../../lib/literature-data';

export const GET: APIRoute = () =>
  new Response(summaryJson, {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
    },
  });
