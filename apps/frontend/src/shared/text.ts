// foldText drops Vietnamese accents and letter case, matching the server's search_text, so a search
// finds a name typed without accents.
export const foldText = (value: string) =>
  value.normalize("NFD").replace(/\p{Mn}/gu, "").toLowerCase().replaceAll("đ", "d");
