import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["**/node_modules", "**/dist", "**/dist-worst", "**/.astro", "**/.wrangler", "web/shots", "world/clips", "film/out"] },
  ...tseslint.configs.recommended,
);
