/** Password rules shared by sign-up, change and reset (also usable for client-side hints). */
export const MIN_PASSWORD = 10;
export const MAX_PASSWORD = 200;

const COMMON = new Set([
  "password", "password1", "password12", "password123", "passw0rd123", "1234567890", "12345678910", "qwertyuiop", "qwerty12345",
  "iloveyou123", "letmein1234", "welcome1234", "admin12345", "wealthora123", "wealthora1234", "changeme123", "abcdefghij", "0123456789",
]);

/** Returns an error message, or null when the password is acceptable. */
export function passwordProblem(password: string, ctx: { email?: string; name?: string } = {}): string | null {
  if (password.length < MIN_PASSWORD) return `Password must be at least ${MIN_PASSWORD} characters.`;
  if (password.length > MAX_PASSWORD) return "Password is too long.";
  const lower = password.toLowerCase();
  if (COMMON.has(lower) || /^(.)\1+$/.test(password)) return "That password is too easy to guess. Choose something less common.";
  const local = ctx.email?.split("@")[0]?.toLowerCase();
  if (local && local.length >= 4 && lower.includes(local)) return "Your password shouldn't contain your email name.";
  if (ctx.name) {
    for (const part of ctx.name.toLowerCase().split(/\s+/)) if (part.length >= 4 && lower.includes(part)) return "Your password shouldn't contain your name.";
  }
  return null;
}
