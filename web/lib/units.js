// Units as people write them: a stored "uL", "ul" or "ug" shows as "µL" or "µg". Display only;
// what is stored and sent to the server stays as typed.
const MICRO = { l: "L", m: "M", g: "g", mol: "mol" };

export function unit(u) {
  const s = String(u ?? "");
  const m = /^[uµ](l|m|g|mol)$/i.exec(s.trim());
  return m ? `µ${MICRO[m[1].toLowerCase()]}` : s;
}

// The same for units inside a line of text, such as a calculator answer ("250 uL of stock").
export function units(text) {
  return String(text ?? "").replace(/(^|[^A-Za-z])u(L|l|M|g|mol)(?![A-Za-z])/g, (_, pre, k) => `${pre}µ${MICRO[k.toLowerCase()]}`);
}
