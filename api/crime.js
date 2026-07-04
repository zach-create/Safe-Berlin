const fs = require("fs");
const path = require("path");

function normalizeZone(item, index) {
  const lat = Number(item.lat ?? item.latitude ?? item.y);
  const lng = Number(item.lng ?? item.lon ?? item.longitude ?? item.x);

  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return null;
  }

  return {
    id: String(item.id ?? item.name ?? `zone-${index}`).toLowerCase().replace(/[^a-z0-9]+/g, "-"),
    name: item.name ?? item.area ?? item.ortsteil ?? `Safety zone ${index + 1}`,
    district: item.district ?? item.bezirk ?? "Berlin",
    lat,
    lng,
    radius: Number(item.radius ?? item.radiusMeters ?? 420),
    risk: Math.max(0, Math.min(100, Number(item.risk ?? item.riskScore ?? item.score ?? 50))),
    peakHours: Array.isArray(item.peakHours) ? item.peakHours.map(Number) : [18, 19, 20, 21, 22],
    crimeTypes: Array.isArray(item.crimeTypes) ? item.crimeTypes : String(item.crimeTypes ?? item.category ?? "reported incidents").split(",").map((value) => value.trim()).filter(Boolean),
    advice: item.advice ?? "Prefer lit, busier roads and avoid isolated shortcuts."
  };
}

function normalizePayload(payload) {
  const rows = Array.isArray(payload) ? payload : payload.zones ?? payload.features ?? payload.data ?? [];
  const zones = rows
    .map((row, index) => {
      if (row && row.type === "Feature") {
        const [lng, lat] = row.geometry?.coordinates ?? [];
        return normalizeZone({ ...row.properties, lat, lng }, index);
      }

      return normalizeZone(row, index);
    })
    .filter(Boolean);

  return {
    source: payload.source ?? "Configured Berlin crime data feed",
    updatedAt: payload.updatedAt ?? new Date().toISOString(),
    zones
  };
}

module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Cache-Control", "s-maxage=3600, stale-while-revalidate=86400");

  try {
    const configuredUrl = process.env.BERLIN_POLICE_CRIME_DATA_URL;

    if (configuredUrl) {
      const response = await fetch(configuredUrl, {
        headers: {
          "accept": "application/json",
          "user-agent": "SafeBerlinNavigator/1.0"
        }
      });

      if (!response.ok) {
        throw new Error(`Crime feed returned ${response.status}`);
      }

      const payload = await response.json();
      return res.status(200).json(normalizePayload(payload));
    }

    const filePath = path.join(process.cwd(), "data", "crime-zones.json");
    const fallback = JSON.parse(fs.readFileSync(filePath, "utf8"));
    return res.status(200).json(fallback);
  } catch (error) {
    const filePath = path.join(process.cwd(), "data", "crime-zones.json");
    const fallback = JSON.parse(fs.readFileSync(filePath, "utf8"));
    return res.status(200).json({
      ...fallback,
      source: `${fallback.source} Fallback used because: ${error.message}`
    });
  }
};
