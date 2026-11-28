export function formatMoney(paise: number): string {
  if (!Number.isSafeInteger(paise) || paise < 0)
    throw new RangeError("Money must be non-negative integer paise.");
  const rupees = Math.floor(paise / 100);
  const remainder = paise % 100;
  return `₹${rupees.toLocaleString("en-IN")}${remainder ? `.${String(remainder).padStart(2, "0")}` : ""}`;
}
