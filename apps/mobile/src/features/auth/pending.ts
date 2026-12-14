// Sign-up → verify → signed in, without asking for the password twice. Held in memory only, never stored.
let pending: { email: string; password: string } | null = null
export const setPendingLogin = (p: { email: string; password: string } | null) => void (pending = p)
export const takePendingLogin = (email: string) => {
  const p = pending && pending.email === email ? pending : null
  pending = null
  return p
}
