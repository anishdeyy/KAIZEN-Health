"use client";

import { useEffect, useRef } from "react";
import "maplibre-gl/dist/maplibre-gl.css";
import type { GpsPoint } from "@/lib/gpsTracker";

interface RouteMapProps {
  points: GpsPoint[];
  isLightTheme?: boolean;
  heightClassName?: string;
}

const DEFAULT_CENTER: [number, number] = [72.8777, 19.076]; // Mumbai fallback before GPS lock

export function RouteMap({
  points,
  isLightTheme = false,
  heightClassName = "h-[300px] sm:h-[340px]",
}: RouteMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<import("maplibre-gl").Map | null>(null);
  const startMarkerRef = useRef<import("maplibre-gl").Marker | null>(null);
  const endMarkerRef = useRef<import("maplibre-gl").Marker | null>(null);
  const libRef = useRef<typeof import("maplibre-gl") | null>(null);
  const styleKeyRef = useRef<string>("");

  const routeColor = isLightTheme ? "#FF6B5B" : "#C6F432";
  const tileUrl = isLightTheme
    ? "https://basemaps.cartocdn.com/light_all/{z}/{x}/{y}@2x.png"
    : "https://basemaps.cartocdn.com/dark_all/{z}/{x}/{y}@2x.png";

  useEffect(() => {
    let cancelled = false;
    const container = containerRef.current;
    if (!container) return;

    const currentStyleKey = isLightTheme ? "light" : "dark";

    async function initMap() {
      const maplibregl = await import("maplibre-gl");
      if (cancelled || !containerRef.current) return;
      libRef.current = maplibregl;

      if (mapRef.current && styleKeyRef.current !== currentStyleKey) {
        mapRef.current.remove();
        mapRef.current = null;
        startMarkerRef.current = null;
        endMarkerRef.current = null;
      }

      if (!mapRef.current) {
        const firstCenter: [number, number] =
          points.length > 0
            ? [points[0].lng, points[0].lat]
            : DEFAULT_CENTER;

        const map = new maplibregl.Map({
          container: containerRef.current,
          center: firstCenter,
          zoom: points.length > 0 ? 15 : 12,
          attributionControl: false,
          style: {
            version: 8,
            sources: {
              basemap: {
                type: "raster",
                tiles: [tileUrl],
                tileSize: 256,
              },
            },
            layers: [
              {
                id: "basemap-layer",
                type: "raster",
                source: "basemap",
              },
            ],
          },
        });

        styleKeyRef.current = currentStyleKey;
        mapRef.current = map;

        map.on("load", () => {
          if (cancelled) return;
          if (!map.getSource("gps-route")) {
            map.addSource("gps-route", {
              type: "geojson",
              data: {
                type: "Feature",
                properties: {},
                geometry: {
                  type: "LineString",
                  coordinates: points.map((p) => [p.lng, p.lat]),
                },
              },
            });
            map.addLayer({
              id: "gps-route-line",
              type: "line",
              source: "gps-route",
              layout: {
                "line-join": "round",
                "line-cap": "round",
              },
              paint: {
                "line-color": routeColor,
                "line-width": 5,
                "line-opacity": 0.95,
              },
            });
          }
        });
      }
    }

    void initMap();

    return () => {
      cancelled = true;
    };
    // Intentionally re-init only when theme style changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLightTheme, tileUrl, routeColor]);

  useEffect(() => {
    return () => {
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
    };
  }, []);

  // Update route polyline + start/end markers + bounds whenever points change
  useEffect(() => {
    const map = mapRef.current;
    const maplibregl = libRef.current;
    if (!map || !maplibregl) return;

    const coords = points.map((p) => [p.lng, p.lat] as [number, number]);
    const src = map.getSource("gps-route") as
      | import("maplibre-gl").GeoJSONSource
      | undefined;

    if (src) {
      src.setData({
        type: "Feature",
        properties: {},
        geometry: {
          type: "LineString",
          coordinates: coords,
        },
      });
    }

    if (coords.length > 0) {
      if (!startMarkerRef.current) {
        const startEl = document.createElement("div");
        startEl.style.width = "12px";
        startEl.style.height = "12px";
        startEl.style.borderRadius = "9999px";
        startEl.style.backgroundColor = "#FFFFFF";
        startEl.style.border = `3px solid ${routeColor}`;
        startMarkerRef.current = new maplibregl.Marker({ element: startEl })
          .setLngLat(coords[0])
          .addTo(map);
      } else {
        startMarkerRef.current.setLngLat(coords[0]);
      }

      const lastCoord = coords[coords.length - 1];
      if (!endMarkerRef.current) {
        const endEl = document.createElement("div");
        endEl.style.width = "16px";
        endEl.style.height = "16px";
        endEl.style.borderRadius = "9999px";
        endEl.style.backgroundColor = routeColor;
        endEl.style.border = "3px solid #FFFFFF";
        endEl.style.boxShadow = "0 0 10px rgba(0,0,0,0.4)";
        endMarkerRef.current = new maplibregl.Marker({ element: endEl })
          .setLngLat(lastCoord)
          .addTo(map);
      } else {
        endMarkerRef.current.setLngLat(lastCoord);
      }

      if (coords.length === 1) {
        map.easeTo({ center: coords[0], zoom: 16, duration: 500 });
      } else {
        const bounds = new maplibregl.LngLatBounds(coords[0], coords[0]);
        for (const c of coords) bounds.extend(c);
        map.fitBounds(bounds, { padding: 48, maxZoom: 16, duration: 400 });
      }
    }
  }, [points, routeColor]);

  return (
    <div
      className={`relative w-full overflow-hidden rounded-2xl border border-[var(--border-card)] bg-[var(--bg-page)] ${heightClassName}`}
    >
      <div ref={containerRef} className="h-full w-full" />
      <div className="pointer-events-none absolute bottom-2 right-2 rounded-md bg-black/55 px-2 py-0.5 text-[10px] font-medium text-white/75">
        OSM · CARTO
      </div>
    </div>
  );
}
