'use client';

import React from 'react';
import {
  ArrowLeft,
  Mountain,
  MapPin,
  Calendar,
  Clock,
  CloudSun,
  Apple,
  Heart,
  Backpack,
  ClipboardCheck,
  Printer,
} from 'lucide-react';
import { Race } from '../types/trailx';

interface AthleteRaceViewProps {
  race: Race;
  athleteName?: string;
  onBack: () => void;
}

export default function AthleteRaceView({
  race,
  athleteName,
  onBack,
}: AthleteRaceViewProps) {
  const gearList = race.gearChecklist || [];
  const dropBags = race.dropBags || [];

  return (
    <div className="max-w-3xl mx-auto space-y-6 pb-12">
      <div className="flex items-center justify-between gap-3 print:hidden">
        <button
          type="button"
          onClick={onBack}
          className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-200 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all"
        >
          <ArrowLeft className="h-4 w-4 text-emerald-400" /> Voltar ao Painel
        </button>

        <button
          type="button"
          onClick={() => window.print()}
          className="px-3.5 py-2 bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/30 text-emerald-400 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all"
        >
          <Printer className="h-4 w-4" /> Imprimir / Guardar PDF
        </button>
      </div>

      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4 shadow-xl print:bg-white print:text-black print:border-slate-300">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] uppercase tracking-widest font-bold text-emerald-400">
            Modo Atleta • Guião de Prova
          </span>
          {athleteName && (
            <span className="text-xs bg-emerald-500/10 text-emerald-300 border border-emerald-500/20 px-3 py-1 rounded-full font-semibold">
              {athleteName}
            </span>
          )}
        </div>

        <h1 className="text-2xl sm:text-4xl font-black text-white print:text-black">
          {race.name}
        </h1>

        <div className="flex flex-wrap gap-4 text-xs text-slate-300 print:text-slate-700 pt-1">
          <span className="flex items-center gap-1.5">
            <MapPin className="h-4 w-4 text-emerald-400" /> {race.location}
          </span>
          <span className="flex items-center gap-1.5">
            <Calendar className="h-4 w-4 text-emerald-400" /> {race.date}
          </span>
          <span className="flex items-center gap-1.5">
            <Mountain className="h-4 w-4 text-emerald-400" /> {race.distance} km • +{race.elevation}m D+
          </span>
          {race.estimatedTotalTime && (
            <span className="flex items-center gap-1.5 text-teal-300 font-bold">
              <Clock className="h-4 w-4" /> Tempo Alvo: {race.estimatedTotalTime}
            </span>
          )}
        </div>

        <div className="grid grid-cols-3 gap-3 pt-3 border-t border-slate-800 text-center">
          <div className="bg-slate-950 p-3 rounded-xl border border-slate-800">
            <span className="text-[11px] text-slate-400 block">Hidratos / Hora</span>
            <strong className="text-base font-black text-emerald-400">
              {race.targetCarbsPerHour}g HC/h
            </strong>
          </div>
          <div className="bg-slate-950 p-3 rounded-xl border border-slate-800">
            <span className="text-[11px] text-slate-400 block">Limiar (LTHR)</span>
            <strong className="text-base font-black text-red-400">
              {race.athleteMetrics?.lthr ? `${race.athleteMetrics.lthr} bpm` : '—'}
            </strong>
          </div>
          <div className="bg-slate-950 p-3 rounded-xl border border-slate-800">
            <span className="text-[11px] text-slate-400 block">LT1 Aeróbio</span>
            <strong className="text-base font-black text-teal-300">
              {race.athleteMetrics?.lt1Hr ? `${race.athleteMetrics.lt1Hr} bpm` : '—'}
            </strong>
          </div>
        </div>
      </div>

      {race.weatherEstimate && (
        <div className="bg-slate-900 border border-blue-500/30 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <CloudSun className="h-6 w-6 text-blue-400 shrink-0" />
            <div className="text-xs">
              <strong className="text-blue-300 uppercase block">Previsão do Tempo</strong>
              <span className="text-slate-300">
                {race.weatherEstimate.condition} • Vento {race.weatherEstimate.wind} • Humidade {race.weatherEstimate.humidity}
              </span>
            </div>
          </div>
          <span className="text-sm font-black text-blue-200 bg-blue-500/10 border border-blue-500/20 px-3 py-1.5 rounded-xl self-start sm:self-auto">
            {race.weatherEstimate.tempMin} / {race.weatherEstimate.tempMax}
          </span>
        </div>
      )}

      {race.preRaceNutrition && (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
          <h2 className="text-xs font-bold uppercase tracking-wider text-emerald-400 flex items-center gap-2">
            <Apple className="h-4 w-4" /> Nutrição Pré-Prova
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="bg-slate-950 p-3.5 rounded-xl border border-slate-800">
              <strong className="text-emerald-400 block mb-1">3 Dias Antes (-3)</strong>
              <span className="text-slate-300">{race.preRaceNutrition.dayMinus3}</span>
            </div>
            <div className="bg-slate-950 p-3.5 rounded-xl border border-slate-800">
              <strong className="text-emerald-400 block mb-1">2 Dias Antes (-2)</strong>
              <span className="text-slate-300">{race.preRaceNutrition.dayMinus2}</span>
            </div>
            <div className="bg-slate-950 p-3.5 rounded-xl border border-slate-800">
              <strong className="text-emerald-400 block mb-1">Véspera (-1)</strong>
              <span className="text-slate-300">{race.preRaceNutrition.dayMinus1}</span>
            </div>
            <div className="bg-slate-950 p-3.5 rounded-xl border border-slate-800">
              <strong className="text-emerald-400 block mb-1">Manhã da Prova</strong>
              <span className="text-slate-300">{race.preRaceNutrition.raceMorning}</span>
            </div>
          </div>
        </div>
      )}

      <div className="space-y-3">
        <h2 className="text-xs font-bold uppercase tracking-wider text-emerald-400 px-1">
          Estratégia por Troço
        </h2>
        {race.planSectors.map((sec, idx) => (
          <div
            key={idx}
            className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-2.5 text-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong className="text-sm font-black text-white">{sec.sector}</strong>
              <span className="text-emerald-400 font-bold">{sec.distanceKm}</span>
            </div>

            {sec.estimatedTimeFormatted && (
              <div className="text-[11px] text-teal-300 font-semibold">
                Duração do troço: {sec.estimatedTimeFormatted} • Passagem acumulada: {sec.cumulativeTimeFormatted}
              </div>
            )}

            <p className="text-slate-300">
              <strong className="text-slate-400">Percurso & Ritmo:</strong> {sec.terrain}
            </p>
            <p className="text-red-400 font-medium flex items-center gap-1.5">
              <Heart className="h-3.5 w-3.5 shrink-0" /> {sec.heartRateZone}
            </p>
            <p className="text-emerald-400 font-medium">
              Nutrição: {sec.carbsTarget} • Hidratação: {sec.hydration}
            </p>
            <div className="bg-slate-950 p-3 rounded-xl border border-slate-800 text-[11px] text-slate-400">
              {sec.nutritionTips}
            </div>
          </div>
        ))}
      </div>

      {dropBags.length > 0 && (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
          <h2 className="text-xs font-bold uppercase tracking-wider text-teal-300 flex items-center gap-2">
            <Backpack className="h-4 w-4" /> Drop Bags & Assistência
          </h2>
          <div className="space-y-2 text-xs">
            {dropBags.map((b) => (
              <div
                key={b.id}
                className="bg-slate-950 p-3 rounded-xl border border-slate-800 flex flex-wrap justify-between gap-2"
              >
                <span>
                  <strong className="text-emerald-400">Km {b.km}</strong> — <strong className="text-white">{b.stationName}</strong>
                </span>
                <span className="text-slate-300">{b.itemsToLeave}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {gearList.length > 0 && (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
          <h2 className="text-xs font-bold uppercase tracking-wider text-emerald-400 flex items-center gap-2">
            <ClipboardCheck className="h-4 w-4" /> Material Obrigatório
          </h2>
          <ul className="space-y-1.5 text-xs text-slate-300">
            {gearList.map((g) => (
              <li key={g.id} className="flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-emerald-400 shrink-0" />
                <span className={g.checked ? 'line-through text-slate-500' : ''}>{g.item}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
