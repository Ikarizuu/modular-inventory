export function formatCurrency(amount: number, currencyCode = "USD", maxDecimals = 2): string {
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: currencyCode,
      minimumFractionDigits: 2,
      maximumFractionDigits: maxDecimals,
    }).format(amount);
  } catch {
    return `${currencyCode} ${amount.toFixed(maxDecimals)}`;
  }
}
