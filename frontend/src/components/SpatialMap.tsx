"use client";

import React, { useMemo, useState } from "react";

interface VillagePoint {
  id: number;
  name: string;
  latitude: number;
  longitude: number;
  distance_from_depot_km: number;
}

interface MachineLoc {
  code: string;
  machine_type: string;
  status: string;
  current_village_name: string;
  current_lat: number;
  current_lon: number;
}

interface RouteBlock {
  booking_code: string;
  machine_code: string;
  operator_name: string;
  origin_village: string;
  origin_lat: number;
  origin_lon: number;
  target_village: string;
  target_lat: number;
  target_lon: number;
  travel_km: number;
  travel_minutes: number;
  service_type: string;
}

const ROUTE_COLORS: Record<string, string> = {
  rotavator: "#15803D",
  seed_drill: "#D97706",
  harvester: "#4338CA",
  straw_reaper: "#0D9488",
};

export default function SpatialMap({
  villages,
  machines,
  routes,
}: {
  villages: VillagePoint[];
  machines: MachineLoc[];
  routes: RouteBlock[];
}) {
  const [hovered, setHovered] = useState<string | null>(null);
  const width = 760;
  const height = 430;
  const pad = 42;

  const project = useMemo(() => {
    if (!villages.length) {
      return (lat: number, lon: number) => ({ x: width / 2, y: height / 2 });
    }
    const lats = villages.map((v) => v.latitude);
    const lons = villages.map((v) => v.longitude);
    const minLat = Math.min(...lats) - 0.025;
    const maxLat = Math.max(...lats) + 0.025;
    const minLon = Math.min(...lons) - 0.03;
    const maxLon = Math.max(...lons) + 0.03;
    return (lat: number, lon: number) => ({
      x: pad + ((lon - minLon) / (maxLon - minLon)) * (width - pad * 2),
      y: height - pad - ((lat - minLat) / (maxLat - minLat)) * (height - pad * 2),
    });
  }, [villages]);

  // Group machines sitting at same village so badges don't stack unreadably
  const machinesByVillage = useMemo(() => {
    const map: Record<string, MachineLoc[]> = {};
    for (const m of machines) {
      map[m.current_village_name] = map[m.current_village_name] || [];
      map[m.current_village_name].push(m);
    }
    return map;
  }, [machines]);

  return (
    <div className="relative bg-white rounded-2xl border border-earth-200 overflow-hidden shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-earth-100 bg-earth-50/70">
        <div>
          <h3 className="text-sm font-semibold text-earth-900">
            Indore District Spatial Routing Map (40 Villages)
          </h3>
          <p className="text-xs text-earth-800/70">
            Optimized village-to-village routes reducing deadhead road distance across Indore district
          </p>
        </div>
        <div className="flex items-center gap-3 text-[11px] text-earth-800/80">
          <span className="flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-full bg-forest-800 inline-block" /> Rau Depot
          </span>
          <span className="flex items-center gap-1">
            <span className="w-3 h-0.5 bg-emerald-700 inline-block" /> Rotavator
          </span>
          <span className="flex items-center gap-1">
            <span className="w-3 h-0.5 bg-amber-600 inline-block" /> Seed Drill
          </span>
          <span className="flex items-center gap-1">
            <span className="w-3 h-0.5 bg-indigo-700 inline-block" /> Harvester
          </span>
        </div>
      </div>

      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto block bg-[#FBFDF8]">
        {/* subtle grid */}
        <defs>
          <pattern id="mapgrid" width="38" height="38" patternUnits="userSpaceOnUse">
            <path d="M 38 0 L 0 0 0 38" fill="none" stroke="#E5EAD9" strokeWidth="0.7" />
          </pattern>
        </defs>
        <rect width={width} height={height} fill="url(#mapgrid)" />

        {/* EFT Spatial Route Arcs */}
        {routes.map((r, i) => {
          const p1 = project(r.origin_lat, r.origin_lon);
          const p2 = project(r.target_lat, r.target_lon);
          if (Math.hypot(p2.x - p1.x, p2.y - p1.y) < 3) return null;
          const mx = (p1.x + p2.x) / 2;
          const my = (p1.y + p2.y) / 2 - 18;
          const col = ROUTE_COLORS[r.service_type] || "#15803D";
          const isHov = hovered === r.booking_code;
          return (
            <g key={`${r.booking_code}-${i}`} onMouseEnter={() => setHovered(r.booking_code)} onMouseLeave={() => setHovered(null)} className="cursor-pointer">
              <path
                d={`M ${p1.x} ${p1.y} Q ${mx} ${my} ${p2.x} ${p2.y}`}
                fill="none"
                stroke={col}
                strokeWidth={isHov ? 3.2 : 1.9}
                strokeDasharray="6 4"
                opacity={isHov ? 1 : 0.72}
              />
              <circle cx={p2.x} cy={p2.y} r={isHov ? 5 : 3.5} fill={col} />
              {r.travel_km > 0 && (
                <text x={mx} y={my - 2} textAnchor="middle" fontSize="9.5" fill={col} fontWeight="600">
                  {r.machine_code} • {r.travel_km}km
                </text>
              )}
            </g>
          );
        })}

        {/* All 40 Indore Villages */}
        {villages.map((v) => {
          const p = project(v.latitude, v.longitude);
          const isDepot = v.name.includes("Rau Depot");
          const here = machinesByVillage[v.name] || [];
          const hasBreakdown = here.some((m) => m.status === "breakdown");
          return (
            <g key={v.id} onMouseEnter={() => setHovered(v.name)} onMouseLeave={() => setHovered(null)}>
              {hasBreakdown && (
                <circle cx={p.x} cy={p.y} r={14} fill="#EF4444" opacity="0.22">
                  <animate attributeName="r" values="8;18;8" dur="1.8s" repeatCount="indefinite" />
                  <animate attributeName="opacity" values="0.35;0.05;0.35" dur="1.8s" repeatCount="indefinite" />
                </circle>
              )}
              <circle
                cx={p.x}
                cy={p.y}
                r={isDepot ? 8 : here.length ? 5.5 : 3.2}
                fill={isDepot ? "#14532D" : hasBreakdown ? "#B91C1C" : here.length ? "#D97706" : "#8FA074"}
                stroke="#fff"
                strokeWidth={isDepot ? 2.5 : 1.2}
              />
              {(isDepot || here.length > 0 || hovered === v.name) && (
                <text
                  x={p.x}
                  y={p.y + (isDepot ? 18 : 13)}
                  textAnchor="middle"
                  fontSize={isDepot ? "10.5" : "9"}
                  fontWeight={isDepot ? "700" : "500"}
                  fill={isDepot ? "#14532D" : "#374151"}
                >
                  {v.name}
                  {here.length > 0 && !isDepot ? ` (${here.length})` : ""}
                </text>
              )}
            </g>
          );
        })}
      </svg>

      {hovered && (
        <div className="px-4 py-2 bg-forest-900 text-white text-xs flex items-center justify-between">
          <span>Inspecting: <strong>{hovered}</strong></span>
          {routes.find((r) => r.booking_code === hovered) && (() => {
            const rt = routes.find((r) => r.booking_code === hovered)!;
            return (
              <span>
                {rt.machine_code} ({rt.operator_name}): {rt.origin_village} → {rt.target_village} ({rt.travel_km} km, {rt.travel_minutes} min)
              </span>
            );
          })()}
        </div>
      )}
    </div>
  );
}
