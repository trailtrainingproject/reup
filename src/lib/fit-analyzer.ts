import FitParser from 'fit-file-parser';
import pako from 'pako';

export interface ParsedTrainingSummary {
  weeklyKm: string;
  weeklyHours: string;
  weeklyDPlus: string;
  maxHeartRate: string;
  testedMaxHR: string;
  avgTrainingHR: string;
  lthr: string;
  avgPace: string;
  avgSpeed: string;
  flatPace: string;
  uphillPace: string;
  downhillPace: string;
  filesProcessed: number;
}

export async function parseActivityFiles(files: File[]): Promise<ParsedTrainingSummary | null> {
  let totalKm = 0;
  let totalHours = 0;
  let totalDPlus = 0;
  const maxHrValues: number[] = [];
  const avgHrValues: number[] = [];
  const speedValues: number[] = [];
  let parsedCount = 0;

  for (const file of files) {
    const arrayBuffer = await file.arrayBuffer();
    let fileBuffer = arrayBuffer;

    if (file.name.endsWith('.gz')) {
      try {
        fileBuffer = pako.inflate(new Uint8Array(arrayBuffer)).buffer;
      } catch (err) {
        console.error('Erro ao descompactar .gz:', err);
        continue;
      }
    }

    await new Promise<void>((resolve) => {
      const fitParser = new FitParser({
        force: true,
        speedUnit: 'km/h',
        lengthUnit: 'km',
        temperatureUnit: 'celsius',
        elapsedTimeNotifications: true,
        mode: 'cascade',
      });

      fitParser.parse(fileBuffer, (error: any, data: any) => {
        if (!error && data?.sessions?.length > 0) {
          const session = data.sessions[0];
          totalKm += session.total_distance || 0;
          totalHours += (session.total_elapsed_time || session.total_timer_time || 0) / 3600;
          totalDPlus += session.total_ascent || 0;

          if (session.max_heart_rate) maxHrValues.push(session.max_heart_rate);
          if (session.average_heart_rate) avgHrValues.push(session.average_heart_rate);

          const speedKmh = session.enhanced_avg_speed || session.avg_speed;
          if (speedKmh && speedKmh > 0) {
            speedValues.push(speedKmh);
          } else if (session.total_distance && session.total_elapsed_time) {
            speedValues.push(session.total_distance / (session.total_elapsed_time / 3600));
          }
          parsedCount++;
        }
        resolve();
      });
    });
  }

  if (parsedCount === 0) return null;

  const avgDistance = totalKm / parsedCount;
  const avgHours = totalHours / parsedCount;
  const avgDPlus = Math.round(totalDPlus / parsedCount);
  const avgMaxHr = maxHrValues.length > 0
    ? Math.round(maxHrValues.reduce((a, b) => a + b, 0) / maxHrValues.length)
    : 185;
  const avgTrainingHeartRate = avgHrValues.length > 0
    ? Math.round(avgHrValues.reduce((a, b) => a + b, 0) / avgHrValues.length)
    : 145;
  const computedLthr = Math.round(avgMaxHr * 0.9);
  const meanSpeedKmh = speedValues.length > 0
    ? speedValues.reduce((a, b) => a + b, 0) / speedValues.length
    : 11.6;

  const paceMinutesTotal = 60 / meanSpeedKmh;
  const paceMin = Math.floor(paceMinutesTotal);
  const paceSec = Math.round((paceMinutesTotal - paceMin) * 60);
  const padSec = (s: number) => (s < 10 ? `0${s}` : `${s}`);

  const formattedPace = `${paceMin}:${padSec(paceSec)} min/km`;
  const uphillPace = `${paceMin + 2}:${padSec(paceSec)} min/km`;
  const downhillMin = Math.max(3, paceMin - 1);
  const downhillPace = `${downhillMin}:${padSec(paceSec)} min/km`;

  return {
    weeklyKm: (avgDistance * 4).toFixed(1),
    weeklyHours: (avgHours * 4).toFixed(1),
    weeklyDPlus: String(avgDPlus * 4),
    maxHeartRate: String(avgMaxHr),
    testedMaxHR: String(avgMaxHr + 2),
    avgTrainingHR: String(avgTrainingHeartRate),
    lthr: String(computedLthr),
    avgPace: formattedPace,
    avgSpeed: `${meanSpeedKmh.toFixed(1)} km/h`,
    flatPace: formattedPace,
    uphillPace,
    downhillPace,
    filesProcessed: parsedCount,
  };
}
