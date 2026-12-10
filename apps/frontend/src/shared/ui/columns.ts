// Table alignment for the whole app. Text, codes, terms, tags and dates stay on the left. Quantities
// (counts, credits, grades, ratios) go on the right, header included, so digits compare down a column.

/** A quantity under a short header: neither the header nor the value wraps. */
export const numberColumn = { align: "right", className: "col-nowrap" } as const;

/** A quantity under a long header: it may wrap, but the width keeps it to two or three lines. */
export const wideNumberColumn = { align: "right", width: 110 } as const;

/** A short code, date or tag that reads badly on two lines. */
export const nowrapColumn = { className: "col-nowrap" } as const;
