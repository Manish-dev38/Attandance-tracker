/** Admin bulk entry: three-digit suffixes, comma/space/newline separated. */
export function parseRollCodes(input: string, cap = 200): string[] {
  const codes = input
    .split(/[\s,]+/)
    .map((value) => value.trim())
    .filter((value) => /^\d{3}$/.test(value))
  return [...new Set(codes)].slice(0, cap)
}

export function matchesRollSuffix(rollNumber: string | null, code: string): boolean {
  if (!rollNumber) return false
  return rollNumber.trim().toLowerCase().endsWith(code)
}
