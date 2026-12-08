/** The calendar date in Vietnam as YYYY-MM-DD, whatever clock the server runs on. */
export const vietnamDate = (date = new Date()) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" }).format(date);
