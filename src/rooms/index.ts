export const ROOM_IDS = ["L1", "L2", "L3", "L4", "L5"] as const;
export type RoomId = typeof ROOM_IDS[number];
// Service spaces have no bedroom device or saved light slots.
export const SERVICE_ROOM = "speaker-gallery" as const;
export const WORLD_ROOMS = [...ROOM_IDS,SERVICE_ROOM] as const;

// Legacy save identifiers stay stable without loading the detached layouts.
export const CHEF_ROOM="chef";
export const QUIET_ROOM="quiet";
export const ART_ROOM="art";
export const WORKSHOP_ROOM="workshop";
export const RECEPTION_ROOM="reception";
export const SPA_ROOM="spa";
export const CAMPUS_ROOM="campus";
export const FITNESS_ROOM="fitness";
export const TERRACE_ROOM="terrace";
export const ARCADE_ROOM="arcade";
export const SCREENING_ROOM="screening";
export const MUSIC_ROOM="music";
export const GREENHOUSE_ROOM="greenhouse";
export const CHESS_ROOM="chess";
export const KOI_ROOM="koi";
export const CONSERVATORY_ROOM="conservatory";
export const WELLNESS_ROOM="wellness";
export const OBSERVATORY_ROOM="observatory";
export const ATELIER_ROOM="atelier";
export const COURT_ROOM="court";
export const LIBRARY_ROOM="library";
export const RETIRED_ESTATE_ROOMS = [
  CHEF_ROOM,QUIET_ROOM,ART_ROOM,WORKSHOP_ROOM,RECEPTION_ROOM,
  SPA_ROOM,CAMPUS_ROOM,FITNESS_ROOM,TERRACE_ROOM,ARCADE_ROOM,
  SCREENING_ROOM,MUSIC_ROOM,GREENHOUSE_ROOM,CHESS_ROOM,KOI_ROOM,
  CONSERVATORY_ROOM,WELLNESS_ROOM,OBSERVATORY_ROOM,ATELIER_ROOM,COURT_ROOM,
  LIBRARY_ROOM,
] as const;
