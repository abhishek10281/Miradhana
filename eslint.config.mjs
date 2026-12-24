import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { FlatCompat } from "@eslint/eslintrc";

const compat = new FlatCompat({ baseDirectory: dirname(fileURLToPath(import.meta.url)) });

/** Abbreviations that hide meaning. Spell them out (response, request, portfolio, message, ...). */
const READABILITY_DENYLIST = [
  "res", "req", "resp", "msg", "pf", "st", "cur", "inv", "tmp", "tot", "val", "arr", "obj", "cb", "fn", "el", "idx",
  "cnt", "num", "str", "ret", "prev", "opts", "cfg", "ctx", "evt", "btn", "len", "pos", "conn", "snap", "sel", "avg",
];

/** Next.js core web vitals + TypeScript rules, React hooks rules as errors. */
const config = [
  { ignores: [".next/**", "node_modules/**", "next-env.d.ts", "test-results/**", "playwright-report/**"] },
  ...compat.extends("next/core-web-vitals", "next/typescript"),
  {
    rules: {
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "error",
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_", ignoreRestSiblings: true }],
      "@typescript-eslint/no-explicit-any": "error",
      "react/jsx-key": "error",
      "react/no-array-index-key": "warn",
      "react/self-closing-comp": "error",
      "prefer-const": "error",
      "no-console": ["warn", { allow: ["warn", "error"] }],
      // Readable names: no single-letter variables or parameters (type parameters like T are fine),
      // and none of the abbreviations that crept in before. Object keys are not checked.
      "id-length": ["error", { min: 2, properties: "never", exceptionPatterns: ["^_$", "^[A-Z]$"] }],
      "id-denylist": ["error", ...READABILITY_DENYLIST],
      "object-shorthand": ["error", "properties"],
      "no-useless-rename": "error",
    },
  },
  {
    // A plain link or path would drop a demo visitor out of /demo (decision 0021).
    files: ["src/**"],
    ignores: ["src/components/AppLink.tsx", "src/lib/useAppPath.ts"],
    rules: {
      "no-restricted-imports": ["error", { paths: [
        { name: "next/link", message: "Use AppLink from @/components/AppLink, which stays inside the demo." },
        { name: "next/navigation", importNames: ["usePathname"], message: "Use useAppPath from @/lib/useAppPath." },
      ] }],
    },
  },
  {
    files: ["scripts/**"],
    rules: { "no-console": "off" },
  },
];

export default config;
