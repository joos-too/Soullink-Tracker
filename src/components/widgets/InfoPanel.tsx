import React from "react";
import type {
  GameVersion,
  LevelCap,
  RivalCap,
  RivalCensorMode,
  Stats,
  UserSettings,
} from "@/src/types/domain.ts";
import Progress from "@/src/components/widgets/Progress.tsx";
import Levelcaps from "@/src/components/widgets/Levelcaps.tsx";
import RunStats from "@/src/components/widgets/RunStats.tsx";
import ItemStats from "@/src/components/widgets/ItemStats.tsx";
import DeathCounter from "@/src/components/widgets/DeathCounter.tsx";
import LegendaryTracker from "@/src/components/widgets/LegendaryTracker.tsx";
interface InfoPanelProps {
  isCustom?: boolean;
  playerNames: string[];
  playerColors: string[];
  levelCaps: LevelCap[];
  rivalCaps: RivalCap[];
  stats: Stats;
  onLevelCapToggle: (index: number) => void;
  onRivalCapToggleDone: (index: number) => void;
  onRivalCapReveal: (index: number) => void;
  onEditCustomCaps?: () => void;
  onStatChange: (stat: keyof Stats, value: string) => void;
  onPlayerStatChange: (
    group: keyof Stats,
    playerIndex: number,
    value: string,
  ) => void;
  legendaryTrackerEnabled: boolean;
  rivalCensorMode: RivalCensorMode;
  hardcoreModeEnabled: boolean;
  onlegendaryIncrement: () => void;
  onlegendaryDecrement: () => void;
  runStartedAt?: number;
  gameVersion?: GameVersion;
  rivalPreferences: UserSettings["rivalPreferences"];
  activeTrackerId?: string | null;
  readOnly?: boolean;
  generationSpritePath?: string | null;
  pokemonGenerationLimit?: number;
}

const InfoPanel: React.FC<InfoPanelProps> = ({
  isCustom = false,
  playerNames,
  playerColors,
  levelCaps,
  rivalCaps,
  stats,
  onLevelCapToggle,
  onRivalCapToggleDone,
  onRivalCapReveal,
  onEditCustomCaps,
  onPlayerStatChange,
  legendaryTrackerEnabled,
  rivalCensorMode,
  hardcoreModeEnabled,
  onlegendaryIncrement,
  onlegendaryDecrement,
  runStartedAt,
  gameVersion,
  rivalPreferences,
  activeTrackerId,
  readOnly = false,
  generationSpritePath,
  pokemonGenerationLimit,
}) => {
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="space-y-4">
          <Progress
            isCustom={isCustom}
            levelCaps={levelCaps}
            rivalCaps={rivalCaps}
            runStartedAt={runStartedAt}
            gameVersion={gameVersion}
            hardcoreModeEnabled={hardcoreModeEnabled}
          />
          <RunStats
            isCustom={isCustom}
            stats={stats}
            levelCaps={levelCaps}
            gameVersion={gameVersion}
          />
          <ItemStats
            playerNames={playerNames}
            playerColors={playerColors}
            stats={stats}
            onPlayerStatChange={onPlayerStatChange}
            readOnly={readOnly}
          />
        </div>

        <Levelcaps
          isCustom={isCustom}
          levelCaps={levelCaps}
          rivalCaps={rivalCaps}
          onLevelCapToggle={onLevelCapToggle}
          onRivalCapToggleDone={onRivalCapToggleDone}
          onRivalCapReveal={onRivalCapReveal}
          onEditCustomCaps={onEditCustomCaps}
          rivalCensorMode={rivalCensorMode}
          hardcoreModeEnabled={hardcoreModeEnabled}
          gameVersion={gameVersion}
          rivalPreferences={rivalPreferences}
          activeTrackerId={activeTrackerId}
          readOnly={readOnly}
        />
      </div>

      <div
        className={`grid grid-cols-1 ${legendaryTrackerEnabled ? "md:grid-cols-2" : ""} gap-6`}
      >
        <DeathCounter
          playerNames={playerNames}
          playerColors={playerColors}
          stats={stats}
        />

        {legendaryTrackerEnabled && (
          <LegendaryTracker
            stats={stats}
            onlegendaryIncrement={onlegendaryIncrement}
            onlegendaryDecrement={onlegendaryDecrement}
            readOnly={readOnly}
            generationSpritePath={generationSpritePath}
            pokemonGenerationLimit={pokemonGenerationLimit}
          />
        )}
      </div>
    </div>
  );
};

export default InfoPanel;
