/*
 * Runtime deployment configuration.
 *
 * Leave this empty for local development, where Vite proxies /api to the local
 * server. A prebuilt Cloudflare Pages upload can set the Worker API origin here
 * without rebuilding the app, for example:
 *
 *   window.__CAKE_ATELIER_API_URL__ = 'https://cake-atelier-api.example.workers.dev/api/v1'
 */
window.__CAKE_ATELIER_API_URL__ = ''
