export function generateId(digits: number): string {
  if (digits <= 0) throw new Error("Number of digits must be positive");
  const min = Math.pow(10, digits - 1);
  const max = Math.pow(10, digits) - 1;
  return Math.floor(Math.random() * (max - min + 1) + min).toString();
}
