import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["**/node_modules", "**/dist", "**/.astro", "world/clips", "film/out"] },
  ...tseslint.configs.recommended,
);
