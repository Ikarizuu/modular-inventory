import { FlatCompat } from "@eslint/eslintrc";

const compat = new FlatCompat();

const config = [
  { ignores: [".next/**", "out/**", "coverage/**", ".agents/**", ".vercel/**", "supabase/.temp/**", "next-env.d.ts"] },
  ...compat.extends("next/core-web-vitals", "next/typescript"),
];

export default config;
