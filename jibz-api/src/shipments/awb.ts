export interface AwbRules { awbPrefixes: string[]; awbFormat: string }

/** "23512345675", "235 1234 5675" and "235-12345675" all become "235-12345675"; other shapes are only tidied. */
export function normalizeAwb(raw: string): string {
  const digits = raw.replace(/[\s-]/g, "");
  return /^\d{11}$/.test(digits) ? `${digits.slice(0, 3)}-${digits.slice(3)}` : raw.trim().toUpperCase();
}

export const isIataAwb = (awb: string) => /^\d{3}-\d{8}$/.test(awb);

/** IATA check digit: the first seven serial digits modulo 7. */
export const checkDigitOk = (awb: string) => {
  const serial = awb.slice(4);
  return Number(serial.slice(0, 7)) % 7 === Number(serial[7]);
};

export const formatToRegExp = (mask: string) =>
  new RegExp(`^${[...mask].map((c) => (c === "#" ? "\\d" : c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))).join("")}$`);

/** Returns an error message, or undefined when the AWB matches the airline's configuration. */
export function awbError(awb: string, airlineName: string, rules: AwbRules): string | undefined {
  if (!formatToRegExp(rules.awbFormat).test(awb)) return `AWB must match the ${airlineName} format ${rules.awbFormat}`;
  if (rules.awbPrefixes.length && !rules.awbPrefixes.some((p) => awb.startsWith(p))) {
    return `${airlineName} AWBs start with ${rules.awbPrefixes.join(" or ")}`;
  }
  return undefined;
}
