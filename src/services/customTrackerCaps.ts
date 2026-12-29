import type { AppState, LevelCap, RivalCap } from "@/src/types/domain.ts";

type CustomTrackerCapState = Pick<AppState, "levelCaps" | "rivalCaps">;

export interface CustomCapDefinitions {
  levelCaps: Pick<LevelCap, "id" | "arena" | "level">[];
  rivalCaps: (Pick<RivalCap, "id" | "location" | "level"> & {
    rival: string;
  })[];
}

/** Captures the editable fields without the current run's progress. */
export function getCustomCapDefinitions(
  state: CustomTrackerCapState,
): CustomCapDefinitions {
  return {
    levelCaps: state.levelCaps.map(({ id, arena, level }) => ({
      id,
      arena,
      level,
    })),
    rivalCaps: state.rivalCaps.map(({ id, rival, location, level }) => ({
      id,
      rival: typeof rival === "string" ? rival : rival.key,
      location,
      level,
    })),
  };
}

/** Applies the edited order and definitions while retaining progress by cap ID. */
export function applyCustomCapDefinitions(
  state: AppState,
  definitions: CustomCapDefinitions,
): AppState {
  const savedArenas = new Map(state.levelCaps.map((cap) => [cap.id, cap]));
  const savedRivals = new Map(state.rivalCaps.map((cap) => [cap.id, cap]));
  return {
    ...state,
    levelCaps: definitions.levelCaps.map((cap) => {
      const saved = savedArenas.get(cap.id);
      return { ...saved, ...cap, done: saved?.done ?? false };
    }),
    rivalCaps: definitions.rivalCaps.map((cap) => {
      const saved = savedRivals.get(cap.id);
      return {
        ...saved,
        ...cap,
        done: saved?.done ?? false,
        revealed: saved?.revealed ?? false,
      };
    }),
  };
}
