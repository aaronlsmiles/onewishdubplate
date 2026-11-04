/**
 * Whether the replay page may be indexed. Only the production stage build says yes: tools/stage.sh builds with
 * PUBLIC_OWD_STAGE=<stage>, which Vite inlines, so the answer is fixed at build time and is no secret. Every other build
 * (local dev, the e2e's `local`, staging, or the variable unset) keeps the page noindex. The room is never indexable
 * (RoomBase.astro, lib/room/headers.ts), whatever the stage.
 */
export const indexable = (stage: string | undefined): boolean => stage === 'production';
