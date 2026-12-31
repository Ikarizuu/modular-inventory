const formats = new Map<string, Intl.NumberFormat>();

export function formatCurrency(amount: number, currencyCode = "USD", maxDecimals = 2): string {
  try {
    const key = currencyCode + ":" + maxDecimals;
    let format = formats.get(key);
    if (!format) {
      format = new Intl.NumberFormat("en-US", {
        style: "currency", currency: currencyCode, minimumFractionDigits: 2, maximumFractionDigits: maxDecimals,
      });
      if (formats.size >= 64) formats.clear();
      formats.set(key, format);
    }
    return format.format(amount);
  } catch {
    return `${currencyCode} ${amount.toFixed(maxDecimals)}`;
  }
}
