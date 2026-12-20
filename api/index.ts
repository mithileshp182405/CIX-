import { createApiApp } from '../server/app.ts';

// Vercel Serverless Function entrypoint handling all /api/* routes.
const app = createApiApp();

export default app;
