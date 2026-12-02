import type { RacePlanSector } from '../types/trailx';

export interface RaceAnalysis {
  totalDistanceKm: number;
  totalElevationGain: number;
  totalElevationLoss: number;
  pointsCount: number;
  estimatedTimeHours: number;
  recommendedCarbsGramPerHour: number;
}

export type GPXStats = RaceAnalysis;

export interface AthletePaceInput {
  flatPace?: string;
  uphillPace?: string;
  downhillPace?: string;
  avgPace?: string;
}

export interface BuildRaceSectorsParams {
  distanceKm: number;
  elevationGain: number;
  carbsPerHour?: number;
  maxHR?: number;
  restHR?: number;
  lthr?: number;
  paces?: AthletePaceInput;
  gpxText?: string | null;
  checkpointKm?: number[];
}

export interface BuildRaceSectorsResult {
  stats: RaceAnalysis;
  sectors: RacePlanSector[];
  totalEstimatedMinutes: number;
  totalEstimatedTime: string;
}

interface TrackPoint {
  lat: number;
  lon: number;
  ele: number | null;
  cumDistKm: number;
}

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function parseTrackPoints(gpxText?: string | null): TrackPoint[] {
  if (!gpxText || typeof DOMParser === 'undefined') return [];

  try {
    const parser = new DOMParser();
    const xml = parser.parseFromString(gpxText, 'application/xml');
    const trkpts = Array.from(xml.getElementsByTagName('trkpt'));
    const ptsSource = trkpts.length > 0 ? trkpts : Array.from(xml.getElementsByTagName('rtept'));

    if (ptsSource.length === 0) return [];

    const points: TrackPoint[] = [];
    let cumDistKm = 0;

    for (let i = 0; i < ptsSource.length; i++) {
      const el = ptsSource[i];
      const lat = parseFloat(el.getAttribute('lat') || '');
      const lon = parseFloat(el.getAttribute('lon') || '');
      if (Number.isNaN(lat) || Number.isNaN(lon)) continue;

      const eleNode = el.getElementsByTagName('ele')[0];
      const eleVal = eleNode && eleNode.textContent ? parseFloat(eleNode.textContent) : NaN;
      const ele = Number.isNaN(eleVal) ? null : eleVal;

      if (points.length > 0) {
        const prev = points[points.length - 1];
        const stepKm = haversineKm(prev.lat, prev.lon, lat, lon);
        if (stepKm < 0.001) continue;
        cumDistKm += stepKm;
      }

      points.push({ lat, lon, ele, cumDistKm });
    }

    return points;
  } catch {
    return [];
  }
}

export function parsePaceToMinPerKm(paceStr?: string, fallbackMinPerKm = 5.5): number {
  if (!paceStr) return fallbackMinPerKm;
  const cleaned = paceStr.trim();

  const mmssMatch = cleaned.match(/(\d+):(\d{1,2})/);
  if (mmssMatch) {
    const mins = parseInt(mmssMatch[1], 10);
    const secs = parseInt(mmssMatch[2], 10);
    if (!Number.isNaN(mins) && !Number.isNaN(secs) && secs < 60) {
      return mins + secs / 60;
    }
  }

  const numMatch = cleaned.match(/(\d+(?:[.,]\d+)?)/);
  if (numMatch) {
    const val = parseFloat(numMatch[1].replace(',', '.'));
    if (!Number.isNaN(val) && val > 2 && val < 25) {
      return val;
    }
  }

  return fallbackMinPerKm;
}

export function formatPaceMinPerKm(paceMinPerKm: number): string {
  const safe = Math.max(2.5, Math.min(25, paceMinPerKm));
  const totalSeconds = Math.round(safe * 60);
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${mins}:${String(secs).padStart(2, '0')} min/km`;
}

export function formatMinutesToDuration(totalMinutes: number): string {
  const safeMins = Math.max(0, Math.round(totalMinutes));
  const hours = Math.floor(safeMins / 60);
  const mins = safeMins % 60;
  if (hours === 0) return `${mins}m`;
  return `${hours}h${String(mins).padStart(2, '0')}m`;
}

function estimateRecommendedCarbs(estimatedHours: number): number {
  if (estimatedHours >= 5) return 80;
  if (estimatedHours >= 3) return 70;
  if (estimatedHours >= 1.5) return 60;
  return 45;
}

export function analyzeGPX(gpxText: string): RaceAnalysis {
  const points = parseTrackPoints(gpxText);
  if (points.length < 2) {
    return {
      totalDistanceKm: 0,
      totalElevationGain: 0,
      totalElevationLoss: 0,
      pointsCount: points.length,
      estimatedTimeHours: 0,
      recommendedCarbsGramPerHour: 60,
    };
  }

  let gain = 0;
  let loss = 0;
  let lastValidEle: number | null = null;

  for (const pt of points) {
    if (pt.ele === null) continue;
    if (lastValidEle !== null) {
      const diff = pt.ele - lastValidEle;
      if (diff > 1.5) gain += diff;
      else if (diff < -1.5) loss += Math.abs(diff);
    }
    lastValidEle = pt.ele;
  }

  const totalDistanceKm = Number(points[points.length - 1].cumDistKm.toFixed(2));
  const totalElevationGain = Math.round(gain);
  const totalElevationLoss = Math.round(loss);

  // Regra base tipo Naismith ajustada a trail running (~10 km/h em plano + 1h por cada 600m D+)
  const estimatedTimeHours = Number(
    (totalDistanceKm / 10 + totalElevationGain / 600).toFixed(1)
  );
  const recommendedCarbsGramPerHour = estimateRecommendedCarbs(estimatedTimeHours);

  return {
    totalDistanceKm,
    totalElevationGain,
    totalElevationLoss,
    pointsCount: points.length,
    estimatedTimeHours,
    recommendedCarbsGramPerHour,
  };
}

function calculateGradientPaceMinPerKm(
  gradient: number,
  flatMinPerKm: number,
  uphillMinPerKm: number,
  downhillMinPerKm: number
): number {
  if (gradient >= -0.02 && gradient <= 0.02) {
    return flatMinPerKm;
  }

  if (gradient > 0.02) {
    const slopeRatio = Math.min(1, Math.max(0, (gradient - 0.02) / 0.1));
    let pace = flatMinPerKm + (uphillMinPerKm - flatMinPerKm) * slopeRatio;

    if (gradient > 0.12) {
      const extraSlope = gradient - 0.12;
      pace *= 1 + extraSlope * 2.4;
    }

    return pace;
  }

  const absGrad = Math.abs(gradient);
  if (absGrad <= 0.08) {
    const t = (absGrad - 0.02) / 0.06;
    return flatMinPerKm + (downhillMinPerKm - flatMinPerKm) * t;
  }

  const extraDrop = Math.min(0.25, absGrad - 0.08);
  return downhillMinPerKm * (1 + extraDrop * 1.65);
}

function calculateFatigueMultiplier(
  progressMidRatio: number,
  totalDistanceKm: number,
  totalElevationGain: number
): number {
  const clampedProgress = Math.max(0, Math.min(1, progressMidRatio));
  const ultraFactor = Math.min(1.5, Math.max(0.4, totalDistanceKm / 42 + totalElevationGain / 3500));
  const lateRaceStart = 0.45;

  if (clampedProgress <= lateRaceStart) {
    return 1 + clampedProgress * 0.04 * ultraFactor;
  }

  const lateProgress = (clampedProgress - lateRaceStart) / (1 - lateRaceStart);
  return 1 + lateRaceStart * 0.04 * ultraFactor + Math.pow(lateProgress, 1.45) * 0.16 * ultraFactor;
}

function buildHeartRateTargetLabel(
  gradient: number,
  maxHR = 185,
  restHR = 50,
  lthr?: number
): string {
  if (lthr && lthr > 90) {
    if (gradient > 0.06) return `Zona 3/4 • ${Math.round(lthr * 0.92)}–${Math.round(lthr * 0.98)} bpm (LTHR ${lthr})`;
    if (gradient < -0.04) return `Zona 2/3 • ${Math.round(lthr * 0.82)}–${Math.round(lthr * 0.9)} bpm`;
    return `Zona 2/3 • ${Math.round(lthr * 0.85)}–${Math.round(lthr * 0.92)} bpm`;
  }

  const hrr = Math.max(40, maxHR - restHR);
  const z2Low = Math.round(restHR + hrr * 0.65);
  const z3High = Math.round(restHR + hrr * 0.82);

  if (gradient > 0.06) return `Controlo Subida • ${z3High - 4}–${z3High + 5} bpm`;
  if (gradient < -0.04) return `Descida • ${z2Low}–${z3High - 3} bpm`;
  return `Aeróbio Base • ${z2Low}–${z3High - 2} bpm`;
}

function getSliceMetrics(
  points: TrackPoint[],
  startKm: number,
  endKm: number,
  fallbackTotalDistKm: number,
  fallbackTotalGainM: number
): { gainM: number; lossM: number; avgGradient: number; terrainLabel: string } {
  const sliceDistKm = Math.max(0.1, endKm - startKm);

  if (points.length >= 2) {
    const subPts = points.filter((p) => p.cumDistKm >= startKm && p.cumDistKm <= endKm);
    if (subPts.length >= 2) {
      let gainM = 0;
      let lossM = 0;
      let prevEle: number | null = null;

      for (const p of subPts) {
        if (p.ele === null) continue;
        if (prevEle !== null) {
          const diff = p.ele - prevEle;
          if (diff > 1.5) gainM += diff;
          else if (diff < -1.5) lossM += Math.abs(diff);
        }
        prevEle = p.ele;
      }

      const avgGradient = (gainM - lossM) / (sliceDistKm * 1000);
      const terrainLabel = `+${Math.round(gainM)}m D+ / -${Math.round(lossM)}m D- (${(avgGradient * 100).toFixed(1)}%)`;
      return { gainM: Math.round(gainM), lossM: Math.round(lossM), avgGradient, terrainLabel };
    }
  }

  const ratio = sliceDistKm / Math.max(1, fallbackTotalDistKm);
  const gainM = Math.round(fallbackTotalGainM * ratio);
  const lossM = Math.round(gainM * 0.92);
  const avgGradient = (gainM - lossM) / (sliceDistKm * 1000);
  const terrainLabel = `+${gainM}m D+ / -${lossM}m D- (estimado)`;

  return { gainM, lossM, avgGradient, terrainLabel };
}

export function buildRaceSectorsFromGPX(params: BuildRaceSectorsParams): BuildRaceSectorsResult {
  const points = parseTrackPoints(params.gpxText);
  const gpxAnalysis = params.gpxText
    ? analyzeGPX(params.gpxText)
    : {
        totalDistanceKm: 0,
        totalElevationGain: 0,
        totalElevationLoss: 0,
        pointsCount: 0,
        estimatedTimeHours: 0,
        recommendedCarbsGramPerHour: params.carbsPerHour || 60,
      };

  const totalDistanceKm = params.distanceKm > 0 ? params.distanceKm : gpxAnalysis.totalDistanceKm || 20;
  const totalElevationGain =
    params.elevationGain > 0 ? params.elevationGain : gpxAnalysis.totalElevationGain || 0;

  const flatPace = parsePaceToMinPerKm(params.paces?.flatPace || params.paces?.avgPace, 5.2);
  const uphillPace = parsePaceToMinPerKm(params.paces?.uphillPace, flatPace * 1.45);
  const downhillPace = parsePaceToMinPerKm(params.paces?.downhillPace, flatPace * 0.93);

  const validCheckpoints = Array.from(
    new Set(
      (params.checkpointKm || [])
        .filter((km) => typeof km === 'number' && !Number.isNaN(km) && km > 0.5 && km < totalDistanceKm - 0.5)
        .sort((a, b) => a - b)
    )
  );

  const boundaries: number[] =
    validCheckpoints.length > 0
      ? [0, ...validCheckpoints, totalDistanceKm]
      : [0, totalDistanceKm * 0.35, totalDistanceKm * 0.72, totalDistanceKm];

  const carbsPerHour = params.carbsPerHour || 60;
  const sectors: RacePlanSector[] = [];
  let cumulativeMinutes = 0;

  for (let i = 0; i < boundaries.length - 1; i++) {
    const startKm = Number(boundaries[i].toFixed(1));
    const endKm = Number(boundaries[i + 1].toFixed(1));
    const segDistKm = Number(Math.max(0.1, endKm - startKm).toFixed(1));

    const { gainM, lossM, avgGradient, terrainLabel } = getSliceMetrics(
      points,
      startKm,
      endKm,
      totalDistanceKm,
      totalElevationGain
    );

    const basePace = calculateGradientPaceMinPerKm(avgGradient, flatPace, uphillPace, downhillPace);
    const midProgress = ((startKm + endKm) / 2) / totalDistanceKm;
    const fatigueFactor = calculateFatigueMultiplier(midProgress, totalDistanceKm, totalElevationGain);
    const adjustedPace = basePace * fatigueFactor;

    const sectorMinutes = segDistKm * adjustedPace;
    cumulativeMinutes += sectorMinutes;

    const totalCarbsGrams = Math.round((sectorMinutes / 60) * carbsPerHour);
    const hydrationMl = Math.round((sectorMinutes / 60) * 550);

    const nutritionTips =
      avgGradient > 0.06
        ? 'Preferir gel ou bebida isotónica de fácil absorção antes de subidas exigentes.'
        : avgGradient < -0.05
        ? 'Aproveitar descida para ingerir líquidos e hidratos com calma, sem forçar o estômago.'
        : 'Manter ingestão regular a cada 20–30 min e repor eletrólitos conforme calor.';

    sectors.push({
      sector: validCheckpoints.length > 0 ? `Troço ${i + 1} (até Km ${endKm})` : `Troço ${i + 1}`,
      distanceKm: `Km ${startKm} → Km ${endKm} (${segDistKm.toFixed(1)} km)`,
      segmentDistanceKm: segDistKm,
      elevationGain: gainM,
      elevationLoss: lossM,
      estimatedMinutes: Number(sectorMinutes.toFixed(1)),
      estimatedTimeFormatted: formatMinutesToDuration(sectorMinutes),
      cumulativeTimeFormatted: formatMinutesToDuration(cumulativeMinutes),
      terrain: terrainLabel,
      targetPace: formatPaceMinPerKm(adjustedPace),
      heartRateZone: buildHeartRateTargetLabel(avgGradient, params.maxHR, params.restHR, params.lthr),
      carbsTarget: `${totalCarbsGrams}g HC (${carbsPerHour}g/h)`,
      totalCarbsGrams,
      hydration: `~${hydrationMl} ml`,
      nutritionTips,
    });
  }

  const totalHours = Number((cumulativeMinutes / 60).toFixed(1));

  return {
    stats: {
      totalDistanceKm: gpxAnalysis.totalDistanceKm || totalDistanceKm,
      totalElevationGain: gpxAnalysis.totalElevationGain || totalElevationGain,
      totalElevationLoss: gpxAnalysis.totalElevationLoss || Math.round(totalElevationGain * 0.92),
      pointsCount: gpxAnalysis.pointsCount,
      estimatedTimeHours: gpxAnalysis.estimatedTimeHours || totalHours,
      recommendedCarbsGramPerHour: gpxAnalysis.recommendedCarbsGramPerHour || carbsPerHour,
    },
    sectors,
    totalEstimatedMinutes: Math.round(cumulativeMinutes),
    totalEstimatedTime: formatMinutesToDuration(cumulativeMinutes),
  };
}
