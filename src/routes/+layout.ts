// Phone-first single-page app: every page renders in the browser (camera, GPS,
// IndexedDB), and server routes under /api do the secret work.
export const ssr = false;
export const prerender = false;
export const trailingSlash = 'never';
