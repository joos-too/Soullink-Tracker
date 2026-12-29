import React, { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import type {
  GameVersion,
  LevelCap,
  RivalCap,
  RivalCensorMode,
  UserSettings,
} from "@/src/types/domain.ts";
import { BadgeImage, RivalImage } from "@/src/components/images/GameImages.tsx";
import { FiEdit2, FiEye, FiEyeOff, FiRefreshCw } from "react-icons/fi";
import { useTranslation } from "react-i18next";
import {
  getLocalizedArenaLabel,
  getLocalizedRivalEntry,
  getLocalizedRivalLocation,
  resolveRivalDisplayName,
} from "@/src/services/gameLocalization.ts";
import {
  canToggleLevelAtIndex,
  canToggleRivalAtIndex,
} from "@/src/utils/bestRun.ts";
import { focusRingTightClasses } from "@/src/styles/focusRing.ts";

interface LevelcapsProps {
  isCustom?: boolean;
  levelCaps: LevelCap[];
  rivalCaps: RivalCap[];
  onLevelCapToggle: (index: number) => void;
  onRivalCapToggleDone: (index: number) => void;
  onRivalCapReveal: (index: number) => void;
  onEditCustomCaps?: () => void;
  rivalCensorMode: RivalCensorMode;
  hardcoreModeEnabled: boolean;
  gameVersion?: GameVersion;
  rivalPreferences: UserSettings["rivalPreferences"];
  activeTrackerId?: string | null;
  readOnly: boolean;
}

const readStoredCapsView = (key: string | null): boolean => {
  if (!key || typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(key) === "rivals";
  } catch {
    return false;
  }
};

const capsFlipDuration = 550;
const capListClasses =
  "p-2 space-y-1 max-h-[50vh] overflow-y-auto overscroll-contain custom-scrollbar md:h-full md:max-h-none md:pr-1";

const Levelcaps: React.FC<LevelcapsProps> = ({
  isCustom = false,
  levelCaps,
  rivalCaps,
  onLevelCapToggle,
  onRivalCapToggleDone,
  onRivalCapReveal,
  onEditCustomCaps,
  rivalCensorMode,
  hardcoreModeEnabled,
  gameVersion,
  rivalPreferences,
  activeTrackerId,
  readOnly,
}) => {
  const { t } = useTranslation();
  const trackerViewStorageKey = activeTrackerId
    ? `soullink:tracker:${activeTrackerId}:caps-view`
    : null;
  const [showRivalCaps, setShowRivalCaps] = useState<boolean>(() =>
    readStoredCapsView(trackerViewStorageKey),
  );
  const [requestedRivalCaps, setRequestedRivalCaps] = useState(showRivalCaps);
  const viewportRef = useRef<HTMLDivElement>(null);
  const flipBodyRef = useRef<HTMLDivElement>(null);
  const gymListRef = useRef<HTMLDivElement>(null);
  const rivalListRef = useRef<HTMLDivElement>(null);
  const animationRef = useRef({
    frame: 0,
    progress: Number(showRivalCaps),
    target: showRivalCaps,
  });
  const effectiveCensorMode: RivalCensorMode = rivalCensorMode;
  const isCensored = effectiveCensorMode !== "off";
  const showLevelsWhileCensored = effectiveCensorMode === "showLevels";
  const nextRivalToRevealIndex = isCensored
    ? rivalCaps.findIndex((cap) => !cap.revealed)
    : -1;
  const versionId = gameVersion?.id;

  useEffect(() => {
    const storedView = readStoredCapsView(trackerViewStorageKey);
    const animation = animationRef.current;
    const viewport = viewportRef.current;
    const flipBody = flipBodyRef.current;
    animation.progress = Number(storedView);
    animation.target = storedView;
    setShowRivalCaps(storedView);
    setRequestedRivalCaps(storedView);

    return () => {
      cancelAnimationFrame(animation.frame);
      viewport?.style.removeProperty("height");
      flipBody?.style.removeProperty("transform");
    };
  }, [trackerViewStorageKey]);

  const toggleCapsView = () => {
    const animation = animationRef.current;
    const next = !animation.target;
    animation.target = next;
    setRequestedRivalCaps(next);
    if (trackerViewStorageKey) {
      try {
        window.localStorage.setItem(
          trackerViewStorageKey,
          next ? "rivals" : "levels",
        );
      } catch {
        // ignore storage errors
      }
    }

    const viewport = viewportRef.current;
    const flipBody = flipBodyRef.current;
    const gymList = gymListRef.current;
    const rivalList = rivalListRef.current;
    if (!viewport || !flipBody || !gymList || !rivalList) {
      animation.progress = Number(next);
      setShowRivalCaps(next);
      return;
    }

    cancelAnimationFrame(animation.frame);
    const from = animation.progress;
    const to = Number(next);
    const duration = Math.abs(to - from) * capsFlipDuration;
    const reducedMotion = window.matchMedia?.(
      "(prefers-reduced-motion: reduce)",
    );
    const compactLayout = window.matchMedia?.("(width < 48rem)");
    const compactHeights = compactLayout?.matches
      ? { gym: gymList.offsetHeight, rival: rivalList.offsetHeight }
      : null;
    const startedAt = performance.now();
    let visibleRivalCaps = showRivalCaps;

    const advanceFlip = (now: number) => {
      const elapsed = Math.max(0, now - startedAt);
      const finished = reducedMotion?.matches || elapsed >= duration;
      const progress = finished
        ? to
        : from + ((to - from) * elapsed) / duration;
      const eased = (1 - Math.cos(progress * Math.PI)) / 2;
      const showRivals = progress >= 0.5;
      animation.progress = progress;

      if (showRivals !== visibleRivalCaps) {
        if (compactLayout?.matches) {
          const outgoing = visibleRivalCaps ? rivalList : gymList;
          const incoming = showRivals ? rivalList : gymList;
          incoming.scrollTop = outgoing.scrollTop;
        }
        visibleRivalCaps = showRivals;
        // eslint-disable-next-line @eslint-react/dom-no-flush-sync -- Swap the visible list before applying its rotation in this animation frame.
        flushSync(() => setShowRivalCaps(showRivals));
      }

      if (finished) {
        viewport.style.removeProperty("height");
        flipBody.style.removeProperty("transform");
        return;
      }

      const angle = 180 * (eased - Number(showRivals));
      flipBody.style.transform = `perspective(1000px) rotateY(${angle}deg)`;
      if (compactLayout?.matches && compactHeights) {
        const height =
          compactHeights.gym * (1 - eased) + compactHeights.rival * eased;
        viewport.style.height = `${height}px`;
      } else {
        viewport.style.removeProperty("height");
      }
      animation.frame = requestAnimationFrame(advanceFlip);
    };

    advanceFlip(startedAt);
  };

  const formatRivalSlug = (value: string) =>
    value
      .split("_")
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(" ");

  const resolvePreferredRivalName = (cap: RivalCap) => {
    if (isCustom && typeof cap.rival === "string") return cap.rival;
    const baseName = resolveRivalDisplayName(t, versionId, cap.id, cap.rival);
    if (typeof cap.rival !== "object") {
      return baseName;
    }
    const preference =
      rivalPreferences?.[cap.rival.key] ??
      gameVersion?.defaultRivalPreferences?.[cap.rival.key] ??
      "male";
    const localizedEntry = getLocalizedRivalEntry(t, cap.rival);
    const localizedName =
      typeof localizedEntry === "string"
        ? undefined
        : localizedEntry.options[preference];
    if (localizedName && localizedName.trim().length > 0) {
      return localizedName;
    }
    const fallbackSlug = cap.rival.options?.[preference];
    return fallbackSlug ? formatRivalSlug(fallbackSlug) : baseName;
  };

  const renderLevelCaps = (level: string) => {
    const hasSlash = level.includes("/");
    const [leftRaw, rightRaw] = hasSlash
      ? level.split("/")
      : [level, undefined];
    const left = (leftRaw || "").trim();
    const right = (rightRaw || "").trim();

    if (!hardcoreModeEnabled) {
      const show = hasSlash ? left : left || right || "";
      return (
        <div className="inline-flex items-center pl-1">
          <span className="min-w-10 px-1 py-0.5 border border-gray-300 dark:border-gray-600 rounded-md text-sm font-bold text-gray-800 dark:text-gray-200 text-center">
            {show}
          </span>
        </div>
      );
    }

    const leftDisplay = hasSlash ? left : left;
    const rightDisplay = hasSlash ? right : "-";
    return (
      <div className="inline-flex items-center gap-1 pl-1">
        <span className="min-w-8 px-1 py-0.5 border border-gray-300 dark:border-gray-600 rounded-md text-sm font-bold text-gray-800 dark:text-gray-200 text-center">
          {leftDisplay}
        </span>
        <span className="min-w-8 px-1 py-0.5 border border-gray-300 dark:border-gray-600 rounded-md text-sm font-bold text-gray-800 dark:text-gray-200 text-center">
          {rightDisplay}
        </span>
      </div>
    );
  };

  const attemptLevelToggle = (index: number) => {
    if (readOnly) return;
    if (canToggleLevelAtIndex(levelCaps, index)) {
      onLevelCapToggle(index);
    }
  };

  const attemptRivalToggle = (index: number) => {
    if (readOnly) return;
    if (canToggleRivalAtIndex(rivalCaps, index)) {
      onRivalCapToggleDone(index);
    }
  };

  const renderLevelCapList = () => (
    <div ref={gymListRef} className={capListClasses} tabIndex={-1}>
      {levelCaps.map((cap, index) => {
        const arenaLabel = isCustom
          ? cap.arena
          : getLocalizedArenaLabel(t, versionId, cap.id, cap.arena);
        const isLevelCapActive =
          !showRivalCaps &&
          !readOnly &&
          canToggleLevelAtIndex(levelCaps, index);
        return (
          <div
            key={cap.id}
            className={`flex items-center justify-between pl-2 py-1.5 border rounded-md ${cap.done ? "bg-green-100 dark:bg-green-900/50 border-green-200 dark:border-green-800" : "bg-gray-50 dark:bg-gray-700/50 border-gray-200 dark:border-gray-600"}`}
          >
            <div className="flex items-center gap-3 grow min-w-0">
              <input
                id={`levelcap-done-${cap.id}`}
                type="checkbox"
                checked={!!cap.done}
                tabIndex={isLevelCapActive ? 0 : -1}
                onChange={() => attemptLevelToggle(index)}
                onClick={(event) => {
                  if (readOnly || !canToggleLevelAtIndex(levelCaps, index)) {
                    event.preventDefault();
                  }
                }}
                aria-label={t("tracker.infoPanel.completedArena", {
                  target: arenaLabel,
                })}
                className={`h-5 w-5 accent-green-600 shrink-0 ${
                  !isLevelCapActive ? "cursor opacity-70" : "cursor-pointer"
                }`}
              />
              <span className="text-sm text-gray-800 dark:text-gray-300 wrap-break-word">
                {arenaLabel}
              </span>
            </div>
            <div className="flex items-center justify-end shrink-0 px-3">
              {!isCustom && (
                <BadgeImage
                  arenaLabel={cap.arena}
                  posIndex={index}
                  badgeSet={gameVersion?.badgeSet}
                />
              )}
              <span className="font-bold text-lg text-gray-800 dark:text-gray-200 text-center">
                {renderLevelCaps(cap.level)}
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );

  const renderRivalCapList = () => (
    <div ref={rivalListRef} className={capListClasses} tabIndex={-1}>
      {rivalCaps.map((cap, index) => {
        const isRivalCapActive =
          showRivalCaps && !readOnly && canToggleRivalAtIndex(rivalCaps, index);
        const isHidden = isCensored && !cap.revealed;
        const canReveal =
          isHidden && index === nextRivalToRevealIndex && !readOnly;

        if (isHidden) {
          const bgClasses = canReveal
            ? "bg-gray-100 dark:bg-gray-700/50 hover:bg-gray-200 dark:hover:bg-gray-700 border-gray-200 dark:border-gray-600"
            : "bg-gray-50 dark:bg-gray-800 border-dashed border-gray-300 dark:border-gray-600";

          const content = (
            <>
              <div className="flex items-center gap-2 grow basis-28 min-w-0 min-h-8">
                {canReveal ? (
                  <FiEye
                    size={16}
                    className="shrink-0 text-gray-600 dark:text-gray-300"
                  />
                ) : (
                  <FiEyeOff
                    size={16}
                    className="shrink-0 text-gray-400 dark:text-gray-500"
                  />
                )}
                <span
                  className={`text-start text-sm wrap-anywhere ${canReveal ? "text-gray-600 dark:text-gray-300" : "text-gray-400 dark:text-gray-500"}`}
                >
                  {canReveal
                    ? t("tracker.infoPanel.nextRival")
                    : t("tracker.infoPanel.futureBattle")}
                </span>
              </div>
              {showLevelsWhileCensored && (
                <div className="flex items-center justify-end shrink-0 ml-auto px-3">
                  <span className="font-bold text-lg text-gray-800 dark:text-gray-200 text-center">
                    {renderLevelCaps(cap.level)}
                  </span>
                </div>
              )}
            </>
          );

          return (
            <div key={cap.id}>
              {canReveal ? (
                <button
                  onClick={() => onRivalCapReveal(index)}
                  tabIndex={showRivalCaps ? 0 : -1}
                  className={`w-full flex flex-wrap items-center justify-between pl-2 py-1.5 border rounded-md ${bgClasses}`}
                >
                  {content}
                </button>
              ) : (
                <div
                  className={`flex flex-wrap items-center justify-between pl-2 py-1.5 border rounded-md cursor-not-allowed ${bgClasses}`}
                >
                  {content}
                </div>
              )}
            </div>
          );
        }

        const rivalName = resolvePreferredRivalName(cap);
        const customLabel = `${rivalName} (${cap.location})`;
        return (
          <div key={cap.id}>
            <div
              className={`flex items-center justify-between pl-2 py-1.5 border rounded-md ${cap.done ? "bg-green-100 dark:bg-green-900/50 border-green-200 dark:border-green-800" : "bg-gray-50 dark:bg-gray-700/50 border-gray-200 dark:border-gray-600"}`}
            >
              <div className="flex items-center gap-3 grow min-w-0">
                <input
                  id={`rivalcap-done-${cap.id}`}
                  type="checkbox"
                  checked={!!cap.done}
                  tabIndex={isRivalCapActive ? 0 : -1}
                  onChange={() => attemptRivalToggle(index)}
                  onClick={(event) => {
                    if (readOnly || !canToggleRivalAtIndex(rivalCaps, index)) {
                      event.preventDefault();
                    }
                  }}
                  aria-label={t("tracker.infoPanel.completedArena", {
                    target: isCustom ? customLabel : rivalName,
                  })}
                  className={`h-5 w-5 accent-green-600 shrink-0 ${
                    isRivalCapActive ? "cursor-pointer" : "cursor opacity-70"
                  }`}
                />
                <span
                  onClick={(event) => event.stopPropagation()}
                  className="text-sm text-gray-800 dark:text-gray-300 wrap-break-word"
                >
                  {isCustom
                    ? customLabel
                    : getLocalizedRivalLocation(
                        t,
                        versionId,
                        cap.id,
                        cap.location,
                      )}
                </span>
              </div>
              <div className="flex items-center justify-end shrink-0 px-3">
                {!isCustom && (
                  <RivalImage
                    rival={cap.rival}
                    preferences={rivalPreferences}
                    defaultPreferences={gameVersion?.defaultRivalPreferences}
                    displayName={rivalName}
                  />
                )}
                <span className="font-bold text-lg text-gray-800 dark:text-gray-200 text-center">
                  {renderLevelCaps(cap.level)}
                </span>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );

  return (
    <div className="bg-white dark:bg-gray-800 rounded-lg shadow-md border border-gray-300 dark:border-gray-700 overflow-hidden flex flex-col">
      <div className="relative shrink-0">
        {isCustom && !readOnly && onEditCustomCaps && (
          <button
            type="button"
            onClick={onEditCustomCaps}
            className={`absolute left-2 top-1/2 -translate-y-1/2 rounded-full p-1 text-white/70 ring-1 ring-white/25 hover:text-white ${focusRingTightClasses}`}
            aria-label={t("modals.editCustomCaps.title")}
            title={t("modals.editCustomCaps.title")}
          >
            <FiEdit2 size={14} />
          </button>
        )}
        <h2
          className="text-center p-2 text-white font-press-start text-[10px] motion-safe:transition-colors duration-300"
          style={{
            backgroundColor: requestedRivalCaps ? "#693992" : "#cf5930",
          }}
        >
          {showRivalCaps
            ? t("tracker.infoPanel.rivalCapsLabel.rivals")
            : t("tracker.infoPanel.rivalCapsLabel.arenas")}
        </h2>
        <button
          onClick={toggleCapsView}
          className={`absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-full text-white/70 hover:text-white hover:bg-black/20 ring-2 ring-white/25 ${focusRingTightClasses}`}
          title={t("tracker.infoPanel.rivalCapsLabel.changeView")}
        >
          <FiRefreshCw
            size={14}
            className={`motion-safe:transition-transform duration-300 ${requestedRivalCaps ? "rotate-180" : ""}`}
          />
        </button>
      </div>

      <div ref={viewportRef} className="relative grow min-h-0">
        <div ref={flipBodyRef} className="relative md:absolute md:inset-0">
          <div
            className={`md:absolute md:inset-0 ${showRivalCaps ? "invisible absolute inset-x-0 top-0 md:hidden" : ""}`}
            inert={showRivalCaps}
          >
            {renderLevelCapList()}
          </div>
          <div
            className={`md:absolute md:inset-0 ${showRivalCaps ? "" : "invisible absolute inset-x-0 top-0 md:hidden"}`}
            inert={!showRivalCaps}
          >
            {renderRivalCapList()}
          </div>
        </div>
      </div>
    </div>
  );
};

export default Levelcaps;
