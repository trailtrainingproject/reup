import { PreRaceNutrition } from '../types/trailx';

export function generatePreRaceNutrition(athleteWeight: number = 70): PreRaceNutrition {
  const baseCarbs = Math.round(athleteWeight * 7);
  const highCarbs = Math.round(athleteWeight * 10);

  return {
    dayMinus3: `Dia -3 (Início Carbo-Loading): ~${baseCarbs}g HC/dia (arroz branco, massa, batata, aveia). Hidratação: 2.5L a 3L com eletrólitos.`,
    dayMinus2: `Dia -2 (Supercompensação): ~${baseCarbs + 50}g HC/dia. Reduzir fibra e gorduras pesadas para conforto gástrico.`,
    dayMinus1: `Dia -1 (Véspera): Carga máxima (~${highCarbs}g HC). Jantar leve de fácil digestão (arroz branco + proteína magra).`,
    raceMorning: `Manhã da Prova (3h antes): Pequeno-almoço rico em HC simples/médios (pão branco, compota, banana ou aveia) + 500ml água com eletrólitos.`,
  };
}
