// @ts-ignore
import gpxParser from 'gpxparser';
import { RacePlanSector } from '../types/trailx';

export interface RaceAnalysis {
  totalDistanceKm: number;
  totalElevationGain: number;
  totalElevationLoss: number;
  estimatedTimeHours: number;
  estimatedTimeFormatted: string;
  recommendedCarbsGramPerHour: number;
  pointsCount: number;
}

export interface PaceProfile {
  flatPace: string;     // ex: "4:30 min/km"
  uphillPace: string;   // ex: "7:45 min/km"
  downhillPace: string; // ex: "4:15 min/km"
}

/** Converte strings como "4:30 min/km" ou "4:30" para minutos decimais (4.5) */
export function parsePaceToMinutes(paceStr: string, fallback: number = 6.0): number {
  if (!paceStr) return fallback;
  const match = paceStr.match(/(\d+):(\d+)/);
  if (!match) return fallback;
  const mins = parseInt(match[1], 10);
  const secs = parseInt(match[2], 10);
  return mins + secs / 60;
}

/** Formata minutos totais em "Xh YYm" */
export function formatMinutesToHours(totalMinutes: number): string {
  const rounded = Math.round(totalMinutes);
  const h = Math.floor(rounded / 60);
  const m = rounded % 60;
  return h > 0 ? `${h}h ${m < 10 ? '0' : ''}${m}m` : `${m}m`;
}

/** Calcula D+ e D- acumulados filtrando ruído GPS (< 1.5m) */
function computeElevationStats(points: any[]): { gain: number; loss: number } {
  let gain = 0;
  let loss = 0;
  let lastValidEle = points[0]?.ele ?? 0;

  for (let i = 1; i < points.length; i++) {
    const ele = points[i]?.ele;
    if (typeof ele !== 'number') continue;
    const diff = ele - lastValidEle;
    // Pequeno filtro de ruído barométrico/GPS
    if (Math.abs(diff) >= 1.5) {
      if (diff > 0) gain += diff;
      else loss += Math.abs(diff);
      lastValidEle = ele;
    }
  }
  return { gain: Math.round(gain), loss: Math.round(loss) };
}

/** Estima tempo de um segmento cruzando distância, D+, D- e perfil de ritmos do atleta */
function estimateSegmentMinutes(
  segDistKm: number,
  segGainM: number,
  segLossM: number,
  paces: PaceProfile,
  fatigueMultiplier: number = 1.0
): number {
  const flatMinKm = parsePaceToMinutes(paces.flatPace, 5.5);
  const uphillMinKm = parsePaceToMinutes(paces.uphillPace, 8.0);
  const downhillMinKm = parsePaceToMinutes(paces.downhillPace, 5.0);

  // Penalização adicional derivada da diferença entre ritmo em subida e plano
  const climbPenaltyFactor = Math.max(0.6, (uphillMinKm - flatMinKm) * 0.25);
  const climbMinutes = (segGainM / 100) * (8 + climbPenaltyFactor * 4);

  // Descidas muito técnicas também abrandam face ao plano puro
  const descentAdjustment = segLossM > 300 ? (segLossM / 100) * 1.2 : 0;

  // Ritmo base ponderado entre plano e descida
  const effectiveBasePace = segLossM > segGainM ? (flatMinKm * 0.6 + downhillMinKm * 0.4) : flatMinKm;
  const baseMinutes = segDistKm * effectiveBasePace;

  return (baseMinutes + climbMinutes + descentAdjustment) * fatigueMultiplier;
}

/** Análise rápida usada pelo modal de upload de GPX */
export function analyzeGPX(gpxString: string, avgPaceMinKm: number = 6): RaceAnalysis {
  const gpx = new gpxParser();
  gpx.parse(gpxString);

  const track = gpx.tracks[0];
  if (!track || !track.points || track.points.length === 0) {
    throw new Error('O ficheiro GPX não contém trilhos válidos.');
  }

  const totalDistanceKm = Math.round((track.distance.total / 1000) * 10) / 10;
  const { gain, loss } = computeElevationStats(track.points);

  const baseTimeMinutes = totalDistanceKm * avgPaceMinKm;
  const elevationExtraMinutes = (gain / 100) * 10;
  const totalEstimatedMinutes = baseTimeMinutes + elevationExtraMinutes;
  const estimatedTimeHours = Math.round((totalEstimatedMinutes / 60) * 10) / 10;

  return {
    totalDistanceKm,
    totalElevationGain: gain,
    totalElevationLoss: loss,
    estimatedTimeHours,
    estimatedTimeFormatted: formatMinutesToHours(totalEstimatedMinutes),
    recommendedCarbsGramPerHour: estimatedTimeHours > 4 ? 85 : 60,
    pointsCount: track.points.length,
  };
}

/** Gera os setores da prova com distâncias reais (em km), D+/D- reais e tempo estimado por troço */
export function buildRaceSectorsFromGPX(params: {
  distanceKm: number;
  elevationGain: number;
  carbsPerHour: number;
  maxHR: number;
  restHR: number;
  paces: PaceProfile;
  gpxText?: string | null;
  checkpointKm?: number[]; // Opcional: permite passar km exatos dos abastecimentos!
}): { sectors: RacePlanSector[]; totalEstimatedTime: string } {
  const { distanceKm, elevationGain, carbsPerHour, maxHR, restHR, paces, gpxText, checkpointKm } = params;

  const hrReserve = maxHR - restHR;
  const z2Upper = Math.round(restHR + hrReserve * 0.7);
  const z3Upper = Math.round(restHR + hrReserve * 0.8);

  // Define os limites dos setores (por defeito 25% / 65% / 100%, ou pelos checkpoints escolhidos)
  const splits = checkpointKm && checkpointKm.length > 0
    ? [...checkpointKm.filter((k) => k > 0 && k < distanceKm), distanceKm]
    : [Number((distanceKm * 0.25).toFixed(1)), Number((distanceKm * 0.65).toFixed(1)), distanceKm];

  let parsedPoints: any[] = [];
  let gpxTotalDistMeters = 0;

  if (gpxText) {
    try {
      const gpx = new gpxParser();
      gpx.parse(gpxText);
      const track = gpx.tracks[0];
      if (track?.points?.length > 0) {
        parsedPoints = track.points;
        gpxTotalDistMeters = track.distance.total || 0;
      }
    } catch (err) {
      console.error('Erro ao fazer parse do GPX:', err);
    }
  }

  const sectors: RacePlanSector[] = [];
  let prevKm = 0;
  let prevPointIndex = 0;
  let cumulativeMinutes = 0;

  splits.forEach((endKm, idx) => {
    const segDistKm = Math.max(0.1, Number((endKm - prevKm).toFixed(1)));
    const ratio = distanceKm > 0 ? segDistKm / distanceKm : 1 / splits.length;

    let segGain = Math.round(elevationGain * ratio);
    let segLoss = Math.round(elevationGain * ratio);

    // Se temos pontos GPX reais, extraímos o troço exato pela distância acumulada
    if (parsedPoints.length > 0 && gpxTotalDistMeters > 0) {
      const targetMeters = (endKm / distanceKm) * gpxTotalDistMeters;
      let endIdx = parsedPoints.length - 1;

      if (idx < splits.length - 1) {
        const foundIdx = parsedPoints.findIndex(
          (p: any, i: number) => i > prevPointIndex && (p.dist || 0) >= targetMeters
        );
        if (foundIdx !== -1) endIdx = foundIdx;
      }

      const segmentPoints = parsedPoints.slice(prevPointIndex, endIdx + 1);
      if (segmentPoints.length > 1) {
        const stats = computeElevationStats(segmentPoints);
        segGain = stats.gain;
        segLoss = stats.loss;
      }
      prevPointIndex = endIdx;
    }

    // Fadiga progressiva: +0% no início, +6% no meio, +12% no final
    const fatigueFactor = 1 + idx * 0.06;
    const estMinutes = estimateSegmentMinutes(segDistKm, segGain, segLoss, paces, fatigueFactor);
    cumulativeMinutes += estMinutes;

    const estHours = estMinutes / 60;
    const isFirst = idx === 0;
    const isLast = idx === splits.length - 1;

    const carbMultiplier = isFirst ? 0.85 : isLast ? 1.1 : 1.0;
    const sectorCarbsPerHour = Math.round(carbsPerHour * carbMultiplier);
    const totalCarbsGrams = Math.round(sectorCarbsPerHour * estHours);

    sectors.push({
      sector: isFirst
        ? `Setor ${idx + 1}: Partida & Gestão Inicial`
        : isLast
        ? `Setor ${idx + 1}: Fase Final & Chegada`
        : `Setor ${idx + 1}: Troço Intermédio / Montanha`,
      distanceKm: `${prevKm.toFixed(1)} km - ${endKm.toFixed(1)} km (${segDistKm} km)`,
      segmentDistanceKm: segDistKm,
      elevationGain: segGain,
      elevationLoss: segLoss,
      estimatedMinutes: Math.round(estMinutes),
      estimatedTimeFormatted: formatMinutesToHours(estMinutes),
      cumulativeTimeFormatted: formatMinutesToHours(cumulativeMinutes),
      terrain: `+${segGain}m D+ / -${segLoss}m D-`,
      targetPace: isFirst
        ? `Controlado (${paces.flatPace})`
        : isLast
        ? 'Progressivo conforme reserva muscular'
        : `Constante / Power Hiking (${paces.uphillPace})`,
      heartRateZone: isFirst
        ? `Z1/Z2 (< ${z2Upper} bpm)`
        : isLast
        ? `Z3/Z4 (${z3Upper} - ${maxHR} bpm)`
        : `Z2/Z3 (${z2Upper} - ${z3Upper} bpm)`,
      carbsTarget: `${sectorCarbsPerHour}g HC/h (~${totalCarbsGrams}g no troço)`,
      totalCarbsGrams,
      hydration: isFirst ? '500ml Água + Eletrólitos/h' : '600-750ml Água com Sódio/h',
      nutritionTips: isFirst
        ? 'Iniciar ingestão líquida aos 20 min. Evitar sobrecarga gástrica cedo.'
        : isLast
        ? 'Priorizar géis líquidos/rápidos. Avaliar cafeína (50-100mg) se necessário.'
        : 'Alternar gel (2:1) com sólido/barra a cada 30-40 min.',
    });

    prevKm = endKm;
  });

  return {
    sectors,
    totalEstimatedTime: formatMinutesToHours(cumulativeMinutes),
  };
}
