import { Race } from '../types/trailx';

export interface LocalAthlete {
  id: string;
  name: string;
  full_name: string;
  email?: string | null;
  phone?: string | null;
  birth_date?: string | null;
  age?: number | null;
  gender?: string;
  weight?: number | null;
  role: 'athlete';
  coach_id: string;
}

const ATHLETES_KEY = 'trailx_local_athletes_v1';
const RACES_KEY = 'trailx_local_races_v1';
const SESSION_KEY = 'trailx_local_session_v1';

const DEFAULT_COACH = {
  id: 'local-coach-1',
  full_name: 'Treinador TrailX (Modo Local)',
};

const SEED_ATHLETES: LocalAthlete[] = [
  {
    id: 'demo-athlete-1',
    name: 'João Silva (Demo)',
    full_name: 'João Silva (Demo)',
    email: 'joao.silva@trailx.pt',
    phone: '912 345 678',
    birth_date: '1992-05-14',
    age: 34,
    gender: 'Masculino',
    weight: 68.5,
    role: 'athlete',
    coach_id: DEFAULT_COACH.id,
  },
];

export const localStorageService = {
  getCoachSession() {
    if (typeof window === 'undefined') return null;
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  },

  loginLocal() {
    if (typeof window === 'undefined') return DEFAULT_COACH;
    localStorage.setItem(SESSION_KEY, JSON.stringify(DEFAULT_COACH));
    return DEFAULT_COACH;
  },

  logoutLocal() {
    if (typeof window === 'undefined') return;
    localStorage.removeItem(SESSION_KEY);
  },

  getAthletes(): LocalAthlete[] {
    if (typeof window === 'undefined') return [];
    const raw = localStorage.getItem(ATHLETES_KEY);
    if (!raw) {
      localStorage.setItem(ATHLETES_KEY, JSON.stringify(SEED_ATHLETES));
      return SEED_ATHLETES;
    }
    try {
      return JSON.parse(raw);
    } catch {
      return [];
    }
  },

  saveAthlete(athlete: LocalAthlete): LocalAthlete[] {
    const current = this.getAthletes();
    const updated = [...current, athlete];
    localStorage.setItem(ATHLETES_KEY, JSON.stringify(updated));
    return updated;
  },

  deleteAthlete(athleteId: string): LocalAthlete[] {
    const current = this.getAthletes();
    const updated = current.filter((a) => a.id !== athleteId);
    localStorage.setItem(ATHLETES_KEY, JSON.stringify(updated));
    return updated;
  },

  getRaces(): Race[] {
    if (typeof window === 'undefined') return [];
    const raw = localStorage.getItem(RACES_KEY);
    if (!raw) return [];
    try {
      return JSON.parse(raw);
    } catch {
      return [];
    }
  },

  saveRace(race: Race): Race[] {
    const current = this.getRaces();
    const exists = current.some((r) => r.id === race.id);
    const updated = exists
      ? current.map((r) => (r.id === race.id ? race : r))
      : [...current, race];
    localStorage.setItem(RACES_KEY, JSON.stringify(updated));
    return updated;
  },

  deleteRace(raceId: string): Race[] {
    const current = this.getRaces();
    const updated = current.filter((r) => r.id !== raceId);
    localStorage.setItem(RACES_KEY, JSON.stringify(updated));
    return updated;
  },
};
