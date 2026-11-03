/** The room's visitor wishes are v001, v002, ... in the database and the api; the page numbers them v1, v2 (the tile says v1). Canonical ids are left as they are. */
export const vlabel = (id: string): string => id.replace(/^v0*(\d+)$/, 'v$1');

/** The same for a phrase the page builds from ids ("fork at v003"). Never run it over a visitor's own words. */
export const vtidy = (phrase: string): string => phrase.replace(/\bv0*(\d+)\b/g, 'v$1');
