import type { NextConfig } from "next";

const development = process.env.NODE_ENV !== "production";

/**
 * Content-Security-Policy for every page. Statements (CAS, salary slips, bank
 * statements) are read in the browser, so the page must not be able to send
 * anything to another host in the background: requests, images, fonts,
 * frames and form posts are limited to Miradhana itself. Google's sign-in
 * page is the one form target outside it (Sign in with Google redirects
 * there). Next.js needs inline scripts and styles; development also needs
 * eval and the hot-reload socket. See docs/specs/cas-import.md.
 */
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${development ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  `connect-src 'self'${development ? " ws: wss:" : ""}`,
  "worker-src 'self' blob:",
  "frame-src 'none'",
  "frame-ancestors 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self' https://accounts.google.com",
].join("; ");

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // The built-in database (PGlite) loads its WebAssembly and data files from its own package at runtime.
  serverExternalPackages: ["@electric-sql/pglite"],
  // The built-in database, Settings → Database, the setup check and account export/deletion read the
  // migration files at runtime; ship them (and PGlite's files) with every route on Vercel.
  outputFileTracingIncludes: {
    "/**": ["./supabase/migrations/*.sql", "./supabase/plain-postgres-roles.sql", "./database/**/*.sql", "./node_modules/@electric-sql/pglite/dist/**"],
  },
  // Some server code opens a folder named by a setting (.miradhana-secrets, .miradhana-sqlite), which the
  // tracer can't follow, so it takes the whole project. Next's build cache alone is hundreds of MB: with it
  // Vercel can't group routes, and past 12 functions its free plan refuses the deployment.
  // `npm run traces:check` keeps this list honest.
  outputFileTracingExcludes: {
    "/**": ["./.next/cache/**", "./.next/types/**", "./.next/diagnostics/**", "./.git/**", "./.github/**", "./.githooks/**", "./.claude/**", "./.vercel/**", "./.miradhana-*/**", "./.env*", "./docs/**", "./scripts/**", "./src/**", "./*.md", "./*.ts", "./*.mjs", "./*.tsbuildinfo", "./tsconfig.json", "./vercel.json", "./knip.json", "./package-lock.json", "./LICENSE", "./.gitignore", "./.git"],
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: contentSecurityPolicy },
          { key: "Referrer-Policy", value: "same-origin" },
          { key: "X-Content-Type-Options", value: "nosniff" },
        ],
      },
    ];
  },
};

export default nextConfig;
