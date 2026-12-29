import type {
  AppState,
  LevelCap,
  RivalCap,
  Stats,
} from "@/src/types/domain.ts";
import { resolveTrackerGame } from "@/src/services/trackerGame.ts";
import { DEFAULT_RULES, DEFAULT_RULESET_ID } from "@/src/data/rulesets.ts";

export const PLAYER1_COLOR = "#cf5930";
export const PLAYER2_COLOR = "#693992";
export const PLAYER3_COLOR = "#2c7b90";
export const PLAYER_COLORS = [PLAYER1_COLOR, PLAYER2_COLOR, PLAYER3_COLOR];

export const MIN_PLAYER_COUNT = 1;
export const MAX_PLAYER_COUNT = 3;

export const sanitizePlayerNames = (names?: string[]): string[] => {
  if (!Array.isArray(names)) {
    return [];
  }
  return names
    .slice(0, MAX_PLAYER_COUNT)
    .map((name) => (typeof name === "string" ? name : ""));
};

export const ensureStatsForPlayers = (
  stats: Stats | undefined,
  playerCount: number,
): Stats => {
  const base = stats ?? {
    runs: 1,
    best: 0,
    top4Items: [],
    deaths: [],
    sumDeaths: [],
    legendaryEncounters: 0,
  };
  const resizeArray = (values: number[]) => {
    const arr = values.slice(0, playerCount);
    while (arr.length < playerCount) {
      arr.push(0);
    }
    return arr;
  };
  return {
    ...base,
    top4Items: resizeArray(base.top4Items),
    deaths: resizeArray(base.deaths),
    sumDeaths: resizeArray(base.sumDeaths),
  };
};

export const sanitizeRules = (rules?: unknown): string[] => {
  if (!Array.isArray(rules)) return [];
  return rules
    .map((entry) => (typeof entry === "string" ? entry.trim() : ""))
    .filter((entry) => entry.length > 0);
};

export const sanitizeTags = (tags?: unknown): string[] => {
  if (!Array.isArray(tags)) return [];
  const seen = new Set<string>();
  const normalized: string[] = [];
  tags.forEach((tag) => {
    if (typeof tag !== "string") return;
    const cleaned = tag.trim();
    if (!cleaned.length) return;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    normalized.push(cleaned);
  });
  return normalized;
};

const DEFAULT_PLAYER_NAME_SET: string[] = [];

export const INITIAL_STATE: AppState = {
  playerNames: DEFAULT_PLAYER_NAME_SET,
  team: [],
  box: [],
  graveyard: [],
  rules: DEFAULT_RULES,
  rulesetId: DEFAULT_RULESET_ID,
  levelCaps: [],
  rivalCaps: [],
  stats: ensureStatsForPlayers(undefined, DEFAULT_PLAYER_NAME_SET.length),
  legendaryTrackerEnabled: true,
  rivalCensorMode: "on",
  hardcoreModeEnabled: false,
  nicknamesEnabled: true,
  infiniteFossilsEnabled: false,
  megaStoneSpriteStyle: "item",
  fossils: [],
  items: [],
  runStartedAt: Date.now(),
};

export interface CustomTrackerCaps {
  levelCaps: Pick<LevelCap, "arena" | "level">[];
  rivalCaps: (Pick<RivalCap, "location" | "level"> & { rival: string })[];
}

/** Validates the editable fields before assigning cap IDs and progress. */
export function hasValidCustomCaps(caps?: CustomTrackerCaps): boolean {
  return Boolean(
    caps?.levelCaps.length &&
    caps.levelCaps.every(({ arena, level }) => arena.trim() && level.trim()) &&
    caps.rivalCaps.every(
      ({ rival, location, level }) =>
        rival.trim() && location.trim() && level.trim(),
    ),
  );
}

/** Builds empty state or initial state for an explicitly selected game. */
export const createInitialState = (
  gameVersionId?: string,
  playerNames?: string[],
  ruleset?: { id?: string; rules?: string[] },
  customCaps?: CustomTrackerCaps,
): AppState => {
  const game = resolveTrackerGame(gameVersionId);
  if (gameVersionId !== undefined && game.kind === "unknown") {
    throw new Error(`Unsupported tracker game version: ${gameVersionId}`);
  }
  const base = JSON.parse(JSON.stringify(INITIAL_STATE)) as AppState;
  const normalizedNames = sanitizePlayerNames(playerNames);
  const normalizedRules = sanitizeRules(
    Array.isArray(ruleset?.rules) ? ruleset?.rules : undefined,
  );

  base.playerNames = normalizedNames;
  base.rules = normalizedRules.length > 0 ? normalizedRules : DEFAULT_RULES;
  base.rulesetId = ruleset?.id || DEFAULT_RULESET_ID;
  base.stats = ensureStatsForPlayers(base.stats, normalizedNames.length);
  const caps =
    game.kind === "official"
      ? game.version
      : game.kind === "custom" && customCaps
        ? {
            levelCaps: customCaps.levelCaps.map((cap, index) => ({
              id: index + 1,
              arena: cap.arena.trim(),
              level: cap.level.trim(),
            })),
            rivalCaps: customCaps.rivalCaps.map((cap, index) => ({
              id: index + 1,
              rival: cap.rival.trim(),
              location: cap.location.trim(),
              level: cap.level.trim(),
            })),
          }
        : INITIAL_STATE;

  base.levelCaps = caps.levelCaps.map((cap) => ({
    ...cap,
    done: false,
  }));
  base.rivalCaps = caps.rivalCaps.map((cap) => ({
    ...cap,
    done: false,
    revealed: false,
  }));
  base.fossils = normalizedNames.map(() => []);
  base.items = normalizedNames.map(() => []);
  base.runStartedAt = Date.now();
  return base;
};

/** Starts another run while retaining rules, settings and cumulative progress. */
export const resetTrackerState = (
  previous: AppState,
  gameVersionId: string,
): AppState => {
  const base = createInitialState(gameVersionId, previous.playerNames);
  const isCustom = resolveTrackerGame(gameVersionId).kind === "custom";
  return {
    ...previous,
    team: base.team,
    box: base.box,
    graveyard: base.graveyard,
    fossils: base.fossils,
    items: base.items,
    levelCaps: isCustom
      ? previous.levelCaps.map((cap) => ({ ...cap, done: false }))
      : base.levelCaps,
    rivalCaps: (isCustom ? previous.rivalCaps : base.rivalCaps).map((cap) => ({
      ...cap,
      done: false,
      revealed:
        previous.rivalCaps.find((saved) => saved.id === cap.id)?.revealed ??
        false,
    })),
    stats: {
      ...previous.stats,
      runs: previous.stats.runs + 1,
      best: Math.max(
        previous.stats.best,
        previous.levelCaps.filter((cap) => cap.done).length,
      ),
      top4Items: base.stats.top4Items,
      deaths: base.stats.deaths,
      sumDeaths: previous.stats.sumDeaths.map(
        (count, index) => count + previous.stats.deaths[index],
      ),
    },
    runStartedAt: base.runStartedAt,
  };
};
