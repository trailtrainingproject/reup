export interface LactateStage {
  id: string;
  stageOrder: number;
  label: string;         // ex: "Patamar 1 (10% subida)"
  paceOrSpeed: string;   // ex: "6:15 min/km" ou "9.6 km/h"
  paceMinutes: number;   // ex: 6.25 (para ordenação e cálculo matemático)
  heartRate: number;     // ex: 142 bpm
  lactateMmol: number;   // ex: 1.4 mmol/L
  rpe?: number;          // ex: 4 (1-10)
}

export interface LactateAnalysisResult {
  baselineLactate: number;
  maxLactate: number;
  lt1Stage: LactateStage | null;
  lt1Hr: number | null;
  lt1Pace: string | null;
  lt1Lactate: number | null;
  lt2Stage: LactateStage | null;
  lt2Hr: number | null;
  lt2Pace: string | null;
  lt2Lactate: number | null;
  recommendedMaxCarbsPerHour: number;
}

export interface SavedLactateTest {
  id: string;
  athlete_id: string;
  test_date: string;
  test_type: 'campo_subida' | 'pista' | 'passadeira' | 'estimado';
  stages: LactateStage[];
  lt1_hr: number | null;
  lt1_pace: string | null;
  lt1_lactate: number | null;
  lt2_hr: number | null;
  lt2_pace: string | null;
  lt2_lactate: number | null;
  notes?: string | null;
}

/**
 * Calcula LT1 e LT2 a partir dos patamares incrementais:
 * - LT1: primeiro patamar com subida >= +0.5 mmol/L acima da linha de base (mínimo inicial)
 * - LT2 (Dmax simplificado): ponto de maior distância vertical face à reta entre o primeiro e o último ponto
 */
export function analyzeLactateCurve(rawStages: LactateStage[]): LactateAnalysisResult {
  const stages = [...rawStages].sort((a, b) => a.stageOrder - b.stageOrder);

  if (stages.length === 0) {
    return {
      baselineLactate: 0,
      maxLactate: 0,
      lt1Stage: null,
      lt1Hr: null,
      lt1Pace: null,
      lt1Lactate: null,
      lt2Stage: null,
      lt2Hr: null,
      lt2Pace: null,
      lt2Lactate: null,
      recommendedMaxCarbsPerHour: 60,
    };
  }

  const baselineLactate = Number(stages[0].lactateMmol.toFixed(2));
  const maxLactate = Number(Math.max(...stages.map((s) => s.lactateMmol)).toFixed(2));

  // LT1: primeira subida sustentada (>= +0.5 mmol/L acima da base)
  const lt1Threshold = baselineLactate + 0.5;
  const lt1Stage =
    stages.find((s, idx) => idx > 0 && s.lactateMmol >= lt1Threshold) || stages[0];

  // LT2 via Dmax simplificado sobre a frequência cardíaca / índice de patamar
  let lt2Stage: LactateStage = stages[stages.length - 1];
  if (stages.length >= 3) {
    const first = stages[0];
    const last = stages[stages.length - 1];
    const x1 = first.heartRate;
    const y1 = first.lactateMmol;
    const x2 = last.heartRate;
    const y2 = last.lactateMmol;

    const dx = x2 - x1;
    const dy = y2 - y1;
    const denom = Math.sqrt(dx * dx + dy * dy);

    if (denom > 0) {
      let maxDist = -1;
      for (let i = 1; i < stages.length - 1; i++) {
        const s = stages[i];
        // Distância perpendicular à reta (x1,y1)-(x2,y2)
        const dist = Math.abs(dy * s.heartRate - dx * s.lactateMmol + x2 * y1 - y2 * x1) / denom;
        if (dist > maxDist) {
          maxDist = dist;
          lt2Stage = s;
        }
      }
    }
  }

  // Se o LT2 detetado ficar abaixo ou igual ao LT1, usa o penúltimo/último patamar válido
  if (lt2Stage.stageOrder <= lt1Stage.stageOrder && stages.length > 1) {
    lt2Stage = stages[stages.length - 1];
  }

  const lt2Lac = Number(lt2Stage.lactateMmol.toFixed(2));
  const recommendedMaxCarbsPerHour = lt2Lac >= 4.0 ? 85 : 65;

  return {
    baselineLactate,
    maxLactate,
    lt1Stage,
    lt1Hr: lt1Stage.heartRate,
    lt1Pace: lt1Stage.paceOrSpeed,
    lt1Lactate: Number(lt1Stage.lactateMmol.toFixed(2)),
    lt2Stage,
    lt2Hr: lt2Stage.heartRate,
    lt2Pace: lt2Stage.paceOrSpeed,
    lt2Lactate: lt2Lac,
    recommendedMaxCarbsPerHour,
  };
}
