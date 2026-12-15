// Turns a Zod failure into one message per field, keyed by its dotted path (first message wins).
export function issuesByPath(issues: readonly { path: readonly PropertyKey[]; message: string }[], drop = 0): Record<string, string> {
  const out: Record<string, string> = {}
  for (const i of issues) {
    const key = i.path.slice(drop).map(String).join('.')
    out[key] ??= i.message
  }
  return out
}
