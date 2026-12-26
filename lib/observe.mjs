export function statistics(values) {
  if (
    values.length !== 5 ||
    !values.every((n) => Number.isInteger(n) && n >= 0)
  )
    return null;
  const sum = (xs) => xs.reduce((a, b) => a + b, 0);
  const total = sum(values),
    before = sum(values.slice(0, 2)) / 2,
    after = sum(values.slice(2)) / 3;
  const round = (x) => (Math.sign(x) * Math.round(Math.abs(x) * 10)) / 10;
  return {
    total,
    average: round(total / 5),
    before: round(before),
    after: round(after),
    delta: round(after - before),
  };
}
