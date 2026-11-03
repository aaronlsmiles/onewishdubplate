/** 1,234: a figure as the page prints it (credits, counts). */
export const figure = (n: number): string => n.toLocaleString('en-GB', { maximumFractionDigits: 0 });

/** "wish" for one, "wishes" for any other count. */
export const wishes = (n: number): string => (n === 1 ? 'wish' : 'wishes');
