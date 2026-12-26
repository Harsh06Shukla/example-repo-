"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Tractor, Wrench, Sprout, ArrowLeft, ShieldCheck, Loader2 } from "lucide-react";
import { apiFetch, isValidIndianPhone, normalizeIndianPhone, sanitizePhoneInput } from "@/lib/api";
import { setSession, UserRole } from "@/lib/auth";

const ROLE_CONFIG: Record<
  UserRole,
  {
    title: string;
    subtitle: string;
    accent: string;
    button: string;
    badge: string;
    redirect: string;
    icon: any;
  }
> = {
  owner: {
    title: "Owner Portal",
    subtitle: "Manage fleet, dispatch schedules, billing, and profitability across all 40 villages.",
    accent: "from-forest-900 to-forest-800",
    button: "bg-forest-800 hover:bg-forest-700 text-white",
    badge: "bg-emerald-100 text-emerald-800",
    redirect: "/dashboard",
    icon: Tractor,
  },
  vendor: {
    title: "Vendor & Partner Portal",
    subtitle: "For field operators, workshop mechanics, spare-part suppliers, and fuel partners.",
    accent: "from-amber-800 to-harvest-700",
    button: "bg-harvest-600 hover:bg-harvest-700 text-white",
    badge: "bg-amber-100 text-amber-900",
    redirect: "/vendor",
    icon: Wrench,
  },
  customer: {
    title: "Customer (Farmer) Portal",
    subtitle: "Book tractors, seed drills & harvesters, save your fields in acres, and view 0% GST bills.",
    accent: "from-emerald-800 to-teal-700",
    button: "bg-teal-700 hover:bg-teal-800 text-white",
    badge: "bg-teal-100 text-teal-900",
    redirect: "/customer",
    icon: Sprout,
  },
};

export default function RoleAuthForm({ role }: { role: UserRole }) {
  const router = useRouter();
  const cfg = ROLE_CONFIG[role];
  const Icon = cfg.icon;

  const [mode, setMode] = useState<"login" | "signup">("login");
  const [villages, setVillages] = useState<any[]>([]);

  // Shared fields
  const [identifier, setIdentifier] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  // Role-specific fields
  const [businessName, setBusinessName] = useState("");
  const [vendorType, setVendorType] = useState("operator");
  const [villageId, setVillageId] = useState("");
  const [fieldLabel, setFieldLabel] = useState("");
  const [fieldValue, setFieldValue] = useState("");
  const [fieldUnit, setFieldUnit] = useState("bigha");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (role === "customer") {
      apiFetch("/api/villages")
        .then((rows) => {
          setVillages(rows);
          if (rows.length) setVillageId(String(rows[0].id));
        })
        .catch(() => {});
    }
  }, [role]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (mode === "login") {
        const res = await apiFetch("/api/auth/login", {
          method: "POST",
          body: JSON.stringify({ role, identifier, password }),
        });
        setSession(res.token, res.user);
        router.push(cfg.redirect);
      } else {
        const cleanedPhone = normalizeIndianPhone(phone);
        if (!isValidIndianPhone(cleanedPhone)) {
          setError("Enter a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9.");
          return;
        }
        const res = await apiFetch("/api/auth/signup", {
          method: "POST",
          body: JSON.stringify({
            role,
            name,
            phone: cleanedPhone,
            email: email || undefined,
            password,
            business_name: businessName || undefined,
            vendor_type: role === "vendor" ? vendorType : undefined,
            village_id: role === "customer" && villageId ? Number(villageId) : undefined,
            initial_field_label: role === "customer" && fieldLabel ? fieldLabel : undefined,
            initial_field_value: role === "customer" && fieldValue ? Number(fieldValue) : undefined,
            initial_field_unit: role === "customer" ? fieldUnit : undefined,
          }),
        });
        setSession(res.token, res.user);
        router.push(cfg.redirect);
      }
    } catch (err: any) {
      setError(err.message || "Authentication failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-earth-50 flex flex-col items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md space-y-4">
        <div className="flex items-center justify-between text-xs">
          <Link href="/login" className="inline-flex items-center gap-1.5 font-semibold text-earth-800/75 hover:text-earth-900">
            <ArrowLeft className="w-3.5 h-3.5" /> Switch Portal
          </Link>
          <span className="font-semibold text-earth-800/60">Dharti Agri Rentals</span>
        </div>

        <div className="bg-white rounded-2xl border border-earth-200 shadow-lg overflow-hidden">
          {/* Branded Header */}
          <div className={`bg-gradient-to-r ${cfg.accent} text-white p-6 space-y-2`}>
            <div className="w-11 h-11 rounded-xl bg-white/15 flex items-center justify-center">
              <Icon className="w-6 h-6 text-harvest-500" />
            </div>
            <h1 className="text-xl font-bold tracking-tight">{cfg.title}</h1>
            <p className="text-xs text-white/85 leading-relaxed">{cfg.subtitle}</p>
          </div>

          {/* Mode Toggle */}
          <div className="p-2 bg-earth-50 border-b border-earth-200 grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setError(null);
              }}
              className={`py-2 rounded-xl text-xs font-bold transition ${
                mode === "login" ? "bg-white text-earth-900 shadow-sm border border-earth-200" : "text-earth-800/65"
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("signup");
                setError(null);
              }}
              className={`py-2 rounded-xl text-xs font-bold transition ${
                mode === "signup" ? "bg-white text-earth-900 shadow-sm border border-earth-200" : "text-earth-800/65"
              }`}
            >
              Create Account
            </button>
          </div>

          <form onSubmit={handleSubmit} className="p-6 space-y-3.5 text-sm">
            {error && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-medium">
                {error}
              </div>
            )}

            {mode === "login" ? (
              <>
                <div>
                  <label className="block text-xs font-semibold text-earth-800/80 mb-1">Mobile Number or Email</label>
                  <input
                    required
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="e.g. 9826011001 or email"
                    className="w-full px-3.5 py-2.5 border border-earth-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-forest-700/20"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-earth-800/80 mb-1">Password</label>
                  <input
                    required
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password"
                    className="w-full px-3.5 py-2.5 border border-earth-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-forest-700/20"
                  />
                </div>
              </>
            ) : (
              <>
                <div>
                  <label className="block text-xs font-semibold text-earth-800/80 mb-1">Full Name</label>
                  <input
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={role === "customer" ? "Farmer Name" : "Full Name"}
                    className="w-full px-3.5 py-2 border border-earth-200 rounded-xl"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-earth-800/80 mb-1">Mobile Number</label>
                    <input
                      required
                      type="tel"
                      inputMode="numeric"
                      maxLength={10}
                      pattern="[6-9][0-9]{9}"
                      title="Enter a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9"
                      value={phone}
                      onChange={(e) => setPhone(sanitizePhoneInput(e.target.value))}
                      placeholder="10-digit mobile"
                      className="w-full px-3.5 py-2 border border-earth-200 rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-earth-800/80 mb-1">Email (optional)</label>
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@example.com"
                      className="w-full px-3.5 py-2 border border-earth-200 rounded-xl"
                    />
                  </div>
                </div>

                {role === "owner" && (
                  <div>
                    <label className="block text-xs font-semibold text-earth-800/80 mb-1">Business Name</label>
                    <input
                      value={businessName}
                      onChange={(e) => setBusinessName(e.target.value)}
                      placeholder="Dharti Agri Rentals"
                      className="w-full px-3.5 py-2 border border-earth-200 rounded-xl"
                    />
                  </div>
                )}

                {role === "vendor" && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-earth-800/80 mb-1">Vendor Category</label>
                      <select
                        value={vendorType}
                        onChange={(e) => setVendorType(e.target.value)}
                        className="w-full px-3 py-2 border border-earth-200 rounded-xl"
                      >
                        <option value="operator">Field Operator</option>
                        <option value="mechanic">Mechanic / Workshop</option>
                        <option value="parts_supplier">Spare Parts Supplier</option>
                        <option value="fuel_partner">Fuel / Diesel Partner</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-earth-800/80 mb-1">Firm / Workshop Name</label>
                      <input
                        value={businessName}
                        onChange={(e) => setBusinessName(e.target.value)}
                        placeholder="Optional"
                        className="w-full px-3.5 py-2 border border-earth-200 rounded-xl"
                      />
                    </div>
                  </div>
                )}

                {role === "customer" && (
                  <>
                    <div>
                      <label className="block text-xs font-semibold text-earth-800/80 mb-1">Village (Indore District)</label>
                      <select
                        value={villageId}
                        onChange={(e) => setVillageId(e.target.value)}
                        className="w-full px-3 py-2 border border-earth-200 rounded-xl"
                      >
                        {villages.map((v) => (
                          <option key={v.id} value={v.id}>
                            {v.name} ({v.tehsil})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="p-3 rounded-xl bg-earth-50 border border-earth-200 space-y-2">
                      <div className="text-[11px] font-semibold text-earth-800/80">Save Your First Field (optional — stored once in acres)</div>
                      <input
                        value={fieldLabel}
                        onChange={(e) => setFieldLabel(e.target.value)}
                        placeholder="Field name (e.g. Roadwala Khet)"
                        className="w-full px-3 py-1.5 bg-white border border-earth-200 rounded-lg text-xs"
                      />
                      <div className="flex gap-2">
                        <input
                          type="number"
                          step="0.1"
                          value={fieldValue}
                          onChange={(e) => setFieldValue(e.target.value)}
                          placeholder="Size (e.g. 12)"
                          className="flex-1 px-3 py-1.5 bg-white border border-earth-200 rounded-lg text-xs"
                        />
                        <select
                          value={fieldUnit}
                          onChange={(e) => setFieldUnit(e.target.value)}
                          className="px-2 py-1.5 bg-white border border-earth-200 rounded-lg text-xs"
                        >
                          <option value="bigha">MP Bigha</option>
                          <option value="acre">Acres</option>
                          <option value="hectare">Hectares</option>
                        </select>
                      </div>
                    </div>
                  </>
                )}

                <div>
                  <label className="block text-xs font-semibold text-earth-800/80 mb-1">Password</label>
                  <input
                    required
                    minLength={4}
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 4 characters"
                    className="w-full px-3.5 py-2 border border-earth-200 rounded-xl"
                  />
                </div>
              </>
            )}

            <button
              disabled={loading}
              type="submit"
              className={`w-full py-3 rounded-xl font-bold text-sm transition shadow-sm flex items-center justify-center gap-2 disabled:opacity-60 ${cfg.button}`}
            >
              {loading && <Loader2 className="w-4 h-4 animate-spin" />}
              {mode === "login" ? `Sign In as ${role.charAt(0).toUpperCase() + role.slice(1)}` : `Create ${role.charAt(0).toUpperCase() + role.slice(1)} Account`}
            </button>

            <div className="flex items-center justify-center gap-1.5 text-[11px] text-earth-800/60 pt-1">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" />
              Separate encrypted login for {role} accounts
            </div>
          </form>
        </div>

        {/* Links to other portals */}
        <div className="flex flex-wrap items-center justify-center gap-3 text-xs text-earth-800/75">
          {role !== "owner" && <Link href="/auth/owner" className="hover:underline font-medium">Owner Login</Link>}
          {role !== "vendor" && <Link href="/auth/vendor" className="hover:underline font-medium">Vendor Login</Link>}
          {role !== "customer" && <Link href="/auth/customer" className="hover:underline font-medium">Customer Login</Link>}
        </div>
      </div>
    </div>
  );
}
