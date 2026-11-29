/** Vietnamese decimals: a comma, with the digits the screen asks for. */
export const decimal = (value: number, digits = 2) => value.toFixed(digits).replace(".", ",");
