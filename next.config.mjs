/** @type {import('next').NextConfig} */
const basePath = '/ia_dashboard';

const nextConfig = {
  basePath,
  // Expose the base path to client code so absolute fetch() calls can prefix it
  // (Next only auto-prefixes next/link and the router, not raw fetch).
  env: {
    NEXT_PUBLIC_BASE_PATH: basePath,
  },
};

export default nextConfig;
