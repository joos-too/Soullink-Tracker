import { GAME_VERSIONS } from "@/src/data/game-versions.ts";
import type { GameVersion } from "@/src/types/domain.ts";

export const CUSTOM_GAME_VERSION_ID = "custom";

type TrackerGame =
  | { kind: "official"; version: GameVersion; generation: number }
  | { kind: "custom" }
  | { kind: "unknown" };

/** Resolves persisted game IDs without substituting a different game. */
export function resolveTrackerGame(gameVersionId?: string): TrackerGame {
  if (gameVersionId === CUSTOM_GAME_VERSION_ID) return { kind: "custom" };
  if (gameVersionId && Object.hasOwn(GAME_VERSIONS, gameVersionId)) {
    return {
      kind: "official",
      version: GAME_VERSIONS[gameVersionId],
      generation: Number(gameVersionId.split("_")[0].slice(3)),
    };
  }
  return { kind: "unknown" };
}
