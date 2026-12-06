import { serve } from '@hono/node-server';
import { createApp } from './app.js';
import { loadServerEnv } from './config/env.js';

const env = loadServerEnv();
const app = createApp({ env });

serve(
  {
    fetch: app.fetch,
    hostname: env.HOST,
    port: env.PORT,
  },
  (info) => {
    console.log(`[xhs-image-saver] Server listening on http://${info.address}:${info.port}`);
  }
);
