export type UserRole = "owner" | "vendor" | "customer";

export interface AuthUser {
  id: number;
  role: UserRole;
  name: string;
  phone: string;
  email?: string | null;
  vendor_type?: string | null;
  business_name?: string | null;
  village_id?: number | null;
  village_name?: string | null;
  farmer_id?: number | null;
}

const TOKEN_KEY = "dharti_auth_token";
const USER_KEY = "dharti_auth_user";

export function getToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(TOKEN_KEY);
}

export function getUser(): AuthUser | null {
  if (typeof window === "undefined") return null;
  const raw = window.localStorage.getItem(USER_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as AuthUser;
  } catch {
    return null;
  }
}

export function setSession(token: string, user: AuthUser): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(TOKEN_KEY, token);
  window.localStorage.setItem(USER_KEY, JSON.stringify(user));
  window.dispatchEvent(new Event("dharti-auth-change"));
}

export function clearSession(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(TOKEN_KEY);
  window.localStorage.removeItem(USER_KEY);
  window.dispatchEvent(new Event("dharti-auth-change"));
}

export function authHeaders(): Record<string, string> {
  const token = getToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}
