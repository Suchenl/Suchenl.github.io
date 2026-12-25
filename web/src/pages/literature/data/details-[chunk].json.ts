import type { APIRoute, GetStaticPaths } from 'astro';
import { detailChunkJsons } from '../../../lib/literature-data';

export const getStaticPaths: GetStaticPaths = () =>
  detailChunkJsons.map((body, chunk) => ({
    params: { chunk: String(chunk) },
    props: { body },
  }));

export const GET: APIRoute = ({ props }) =>
  new Response(props.body as string, {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
    },
  });
