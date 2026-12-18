import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // The built-in database (PGlite) loads its WebAssembly and data files from its own package at runtime.
  serverExternalPackages: ["@electric-sql/pglite"],
  // The built-in database, the setup check and account export/deletion read the
  // migration files at runtime; ship them (and PGlite's files) with every route on Vercel.
  outputFileTracingIncludes: {
    "/**": ["./supabase/migrations/*.sql", "./node_modules/@electric-sql/pglite/dist/**"],
  },
};

export default nextConfig;
