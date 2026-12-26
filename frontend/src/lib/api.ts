export const API_BASE = "";

export async function apiFetch<T = any>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options?.headers || {}),
    },
    cache: "no-store",
  });
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const err = await res.json();
      msg = err.detail || err.message || msg;
    } catch {
      // ignore json parse error
    }
    throw new Error(msg);
  }
  return res.json();
}

export function formatINR(value: number | undefined | null): string {
  const num = Number(value || 0);
  return "₹" + num.toLocaleString("en-IN", { maximumFractionDigits: 0 });
}

export function formatTime(iso: string | undefined | null): string {
  if (!iso) return "-";
  const d = new Date(iso);
  return d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: true });
}

export function formatDateTime(iso: string | undefined | null): string {
  if (!iso) return "-";
  const d = new Date(iso);
  return d.toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", hour12: true });
}

export function normalizeIndianPhone(phone: string): string {
  const digits = (phone || "").replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) return digits.slice(2);
  if (digits.length === 11 && digits.startsWith("0")) return digits.slice(1);
  return digits;
}

export function isValidIndianPhone(phone: string): boolean {
  return /^[6-9]\d{9}$/.test(normalizeIndianPhone(phone));
}

export function sanitizePhoneInput(value: string): string {
  return (value || "").replace(/\D/g, "").slice(0, 10);
}

export function toWaUrl(phone: string, text: string): string {
  const digits = normalizeIndianPhone(phone);

  // Validate Indian mobile number
  if (!/^[6-9]\d{9}$/.test(digits)) {
    throw new Error("Invalid phone number. Enter a valid 10-digit Indian mobile number.");
  }

  const e164 = `91${digits}`;

  return `https://wa.me/${e164}?text=${encodeURIComponent(text)}`;
}

export const SERVICE_META: Record<string, { label: string; badge: string; bar: string; rateLabel: string }> = {
  rotavator: {
    label: "Tractor + Rotavator",
    badge: "bg-emerald-100 text-emerald-800 border-emerald-200",
    bar: "bg-emerald-600",
    rateLabel: "₹1,000/hr",
  },
  seed_drill: {
    label: "Seed Drill",
    badge: "bg-amber-100 text-amber-800 border-amber-200",
    bar: "bg-amber-500",
    rateLabel: "₹900/acre",
  },
  harvester: {
    label: "Combine Harvester",
    badge: "bg-indigo-100 text-indigo-800 border-indigo-200",
    bar: "bg-indigo-600",
    rateLabel: "₹2,000/acre",
  },
  straw_reaper: {
    label: "Straw Reaper",
    badge: "bg-teal-100 text-teal-800 border-teal-200",
    bar: "bg-teal-600",
    rateLabel: "₹600/acre",
  },
};

export const CHANNEL_META: Record<string, string> = {
  phone: "Phone Call",
  missed_call: "Missed Call",
  whatsapp_voice: "WhatsApp Voice",
  sarpanch_bulk: "Bulk Group",
  web: "Web Portal",
};
