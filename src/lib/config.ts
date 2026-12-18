export class UserError extends Error {
  readonly status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.name = "UserError";
    this.status = status;
  }
}

export function isProduction(): boolean {
  return process.env.NODE_ENV === "production" || process.env.VERCEL === "1";
}

export function isDemoMode(): boolean {
  if (process.env.DEMO_MODE === "1") return true;
  if (process.env.DEMO_MODE === "0") return false;
  return !isProduction() && !(process.env.DATABASE_URL || process.env.POSTGRES_URL);
}

const DEV_SESSION_SECRET = "tohlda-local-dev-only-session-secret-0000";

export function sessionSecret(): string {
  const configured = process.env.SESSION_SECRET ?? "";
  if (configured.length >= 32) return configured;
  if (isProduction()) {
    throw new Error("SESSION_SECRET must be set to at least 32 characters in production.");
  }
  return DEV_SESSION_SECRET;
}

export function cronSecret(): string {
  return process.env.CRON_SECRET ?? "";
}

export const PASSWORD_MIN_LENGTH = 10;

export function validatePassword(password: string, email: string): void {
  if (password.length < PASSWORD_MIN_LENGTH) {
    throw new UserError(`Use a password of at least ${PASSWORD_MIN_LENGTH} characters.`);
  }
  if (password.length > 200) {
    throw new UserError("That password is too long.");
  }
  const lowered = password.toLowerCase();
  const local = email.split("@")[0]?.toLowerCase() ?? "";
  if (lowered === email.toLowerCase() || (local.length >= 4 && lowered.includes(local))) {
    throw new UserError("The password cannot contain the account email.");
  }
  if (new Set(password).size < 4) {
    throw new UserError("Use a password with more variety.");
  }
}
