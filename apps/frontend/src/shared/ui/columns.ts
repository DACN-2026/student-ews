// Table alignment for the whole app. Names and running text stay on the left. Short values (figures,
// codes, terms, dates, tags and actions) sit in the middle, header included.

/** A short value that reads badly on two lines: a code, term, date, tag or action. */
export const centerColumn = { align: "center", className: "col-nowrap" } as const;

/** A quantity under a short header: neither the header nor the value wraps. */
export const numberColumn = centerColumn;

/** A quantity under a long header: the header takes up to two lines, see col-wide in styles.css. */
export const wideNumberColumn = { align: "center", width: 96, className: "col-wide" } as const;

/** Running text: it wraps, but keeps room for about thirty characters a line. */
export const longColumn = { className: "col-long" } as const;

/** Left-aligned text that stays on one line: a name or an identifier. */
export const nowrapColumn = { className: "col-nowrap" } as const;
