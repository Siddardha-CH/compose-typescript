const DIGITS = new Map([..."ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"].map((digit, i) => [digit, i]));

/** The numbers of one entry of a source map: base 64, five bits per digit, the lowest first, and the sign at the end. */
const readNumbers = (entry) => {
  const numbers = [];
  let value = 0;
  let shift = 0;
  for (const character of entry) {
    const digit = DIGITS.get(character);
    value += (digit & 31) << shift;
    if (digit & 32) shift += 5;
    else {
      numbers.push(value & 1 ? -(value >> 1) : value >> 1);
      value = shift = 0;
    }
  }
  return numbers;
};

/** How many characters of finished code come from each source. What has no source, such as the code between modules, is left out. */
export const bytesPerSource = (code, map) => {
  const found = new Map();
  if (!map) return found;
  const lines = code.split("\n");
  let source = 0;
  map.mappings.split(";").forEach((entries, i) => {
    let column = 0;
    let from = null;
    const add = (end) => {
      if (from !== null) found.set(map.sources[from.source], (found.get(map.sources[from.source]) ?? 0) + end - from.column);
    };
    for (const entry of entries ? entries.split(",") : []) {
      const numbers = readNumbers(entry);
      add(column + numbers[0]);
      column += numbers[0];
      if (numbers.length > 1) source += numbers[1];
      from = numbers.length > 1 ? { source, column } : null;
    }
    add(lines[i]?.length ?? column);
  });
  return found;
};
