export interface PreRaceNutritionPlan {
  dayMinus3: string;
  dayMinus2: string;
  dayMinus1: string;
  raceMorning: string;
}

export interface DuringRaceSectorNutrition {
  sectorHours: number;
  targetCarbsPerHour: number;
  totalCarbsGrams: number;
  hydrationMlPerHour: number;
  totalHydrationMl: number;
  sodiumMgPerHour: number;
  totalSodiumMg: number;
  intakeEveryMinutes: number;
  practicalMix: string;
  stomachNote: string;
}

export interface DuringRaceSummary {
  totalCarbsGrams: number;
  totalHydrationMl: number;
  totalHydrationLiters: number;
  totalSodiumMg: number;
  estimatedGels25g: number;
}

/**
 * Gera o plano de carbo-loading pré-prova ajustado ao peso do atleta (kg).
 */
export function generatePreRaceNutrition(weightKg: number = 70): PreRaceNutritionPlan {
  const safeWeight = weightKg && weightKg > 0 ? weightKg : 70;

  const carbsMinus3 = Math.round(safeWeight * 5);
  const carbsMinus2 = Math.round(safeWeight * 7);
  const carbsMinus1 = Math.round(safeWeight * 8);
  const morningCarbs = Math.round(safeWeight * 1.5);
  const morningWaterMl = Math.round(safeWeight * 6);

  return {
    dayMinus3: `~${carbsMinus3}g HC/dia (${Math.round(carbsMinus3 / 4)}g por refeição). Base de arroz, massa, batata e fruta; reduzir excesso de gordura e fibra pesada.`,
    dayMinus2: `~${carbsMinus2}g HC/dia. Reforçar hidratos complexos em todas as refeições principais e manter boa hidratação ao longo do dia.`,
    dayMinus1: `~${carbsMinus1}g HC/dia. Refeições familiares e de fácil digestão; evitar alimentos novos, picantes ou muito fibrosos e preparar já géis/cantis.`,
    raceMorning: `2h30 a 3h antes da partida: ~${morningCarbs}g HC de fácil digestão + ~${morningWaterMl} ml de água/isotónico. Último gel ou gole curto 15–20 min antes do início.`,
  };
}

/**
 * Calcula a nutrição durante a prova para um troço específico com base na duração,
 * alvo de hidratos/hora, peso do atleta e condições térmicas.
 */
export function buildDuringRaceSectorNutrition(params: {
  durationMinutes: number;
  carbsPerHour: number;
  weightKg?: number;
  tempMaxCelsius?: number;
  isHotOrHumid?: boolean;
}): DuringRaceSectorNutrition {
  const safeMinutes = Math.max(15, params.durationMinutes || 60);
  const sectorHours = Number((safeMinutes / 60).toFixed(2));
  const weightKg = params.weightKg && params.weightKg > 0 ? params.weightKg : 70;
  const tempMax = params.tempMaxCelsius ?? 18;
  const isWarm = Boolean(params.isHotOrHumid) || tempMax >= 24;

  const targetCarbsPerHour = Math.max(
    20,
    Math.min(110, Math.round(params.carbsPerHour || 60))
  );
  const totalCarbsGrams = Math.round(targetCarbsPerHour * sectorHours);

  const baseMlPerHour = isWarm ? 700 : 520;
  const hydrationMlPerHour = Math.round(
    Math.min(950, Math.max(400, baseMlPerHour + (weightKg - 70) * 3))
  );
  const totalHydrationMl = Math.round(hydrationMlPerHour * sectorHours);

  const baseSodiumPerHour = isWarm ? 900 : 600;
  const sodiumMgPerHour = Math.round(
    Math.min(1200, Math.max(400, baseSodiumPerHour + (sectorHours >= 2.5 ? 100 : 0)))
  );
  const totalSodiumMg = Math.round(sodiumMgPerHour * sectorHours);

  const intakeEveryMinutes = targetCarbsPerHour >= 75 ? 20 : 25;

  const flaskCarbs = Math.min(totalCarbsGrams, Math.round(30 * sectorHours));
  const remainingCarbs = Math.max(0, totalCarbsGrams - flaskCarbs);
  const gelsNeeded = Math.round(remainingCarbs / 25);

  const mixParts: string[] = [];
  if (flaskCarbs > 0) mixParts.push(`${flaskCarbs}g HC na bebida`);
  if (gelsNeeded > 0) mixParts.push(`${gelsNeeded} gel(is) (~25g HC)`);
  if (mixParts.length === 0) mixParts.push(`${totalCarbsGrams}g HC em gel/mastigável`);

  const practicalMix = `${mixParts.join(' + ')} (alvo ~${totalCarbsGrams}g HC no troço)`;

  const stomachNote = isWarm
    ? 'Condições quentes/húmidas: beber em goles curtos a cada 10–15 min e priorizar hidratos fáceis de digerir.'
    : 'Manter ingestão regular a cada 20–25 min; se houver desconforto GI, reduzir temporariamente 10–15g HC/h.';

  return {
    sectorHours,
    targetCarbsPerHour,
    totalCarbsGrams,
    hydrationMlPerHour,
    totalHydrationMl,
    sodiumMgPerHour,
    totalSodiumMg,
    intakeEveryMinutes,
    practicalMix,
    stomachNote,
  };
}

/**
 * Resume o total de nutrição de uma prova a partir dos cálculos por troço.
 */
export function summarizeDuringRacePlan(
  sectorsNutrition: DuringRaceSectorNutrition[]
): DuringRaceSummary {
  const totalCarbsGrams = sectorsNutrition.reduce(
    (sum, item) => sum + item.totalCarbsGrams,
    0
  );
  const totalHydrationMl = sectorsNutrition.reduce(
    (sum, item) => sum + item.totalHydrationMl,
    0
  );
  const totalSodiumMg = sectorsNutrition.reduce(
    (sum, item) => sum + item.totalSodiumMg,
    0
  );

  return {
    totalCarbsGrams,
    totalHydrationMl,
    totalHydrationLiters: Number((totalHydrationMl / 1000).toFixed(1)),
    totalSodiumMg,
    estimatedGels25g: Math.ceil(totalCarbsGrams / 25),
  };
}
