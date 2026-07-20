// Prefix for API/asset URLs when the app is served under a basePath
// (e.g. /ia_dashboard behind a reverse proxy). Next.js does NOT auto-prefix
// raw fetch()/window.open() calls, so we do it explicitly.
export const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH || '';

export const apiUrl = (path) => `${BASE_PATH}${path}`;
