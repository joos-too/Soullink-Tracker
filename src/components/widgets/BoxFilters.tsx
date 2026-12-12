import React from "react";
import { useTranslation } from "react-i18next";
import {
  FiChevronDown,
  FiChevronUp,
  FiEyeOff,
  FiFilter,
  FiX,
} from "react-icons/fi";
import TypeBadge from "@/src/components/badges/TypeBadge.tsx";
import ToggleSwitch from "@/src/components/toggles/ToggleSwitch.tsx";
import { focusRingClasses } from "@/src/styles/focusRing.ts";
import { ALL_TYPE_SLUGS } from "@/src/data/pokemon";

export interface TypeFilterEntry {
  types: string[];
  playerIndex: number | null; // null = any player
  auto?: true; // Absent for manual and legacy selections.
}

interface BoxFiltersProps {
  playerNames: string[];
  playerColors: string[];
  typeFilter: TypeFilterEntry;
  onTypeFilterChange: (filter: TypeFilterEntry) => void;
  hideHiddenLinks: boolean;
  onHideHiddenLinksChange: (value: boolean) => void;
  hasHiddenLinks: boolean;
  onResetHiddenLinks?: () => void;
  playerTypeSlugs: Map<number, Set<string>>;
  expanded: boolean;
  onExpandedChange: (value: boolean) => void;
}

const BoxFilters: React.FC<BoxFiltersProps> = ({
  playerNames,
  playerColors,
  typeFilter,
  onTypeFilterChange,
  hideHiddenLinks,
  onHideHiddenLinksChange,
  hasHiddenLinks,
  onResetHiddenLinks,
  playerTypeSlugs,
  expanded,
  onExpandedChange,
}) => {
  const { t } = useTranslation();
  const setExpanded = onExpandedChange;

  const activeCount = typeFilter.types.length;
  const hasActiveFilters = activeCount > 0;
  const autoAvailable = typeFilter.playerIndex !== null;
  const autoActive = autoAvailable && typeFilter.auto === true;
  const canClearFilters = hasActiveFilters || autoActive;

  const toggleType = (slug: string) => {
    const next = typeFilter.types.includes(slug)
      ? typeFilter.types.filter((s) => s !== slug)
      : [...typeFilter.types, slug];
    onTypeFilterChange({ types: next, playerIndex: typeFilter.playerIndex });
  };

  const autoFilterForPlayer = (playerIndex: number): TypeFilterEntry => {
    const teamTypes = playerTypeSlugs.get(playerIndex);
    return {
      types: ALL_TYPE_SLUGS.filter((slug) => !teamTypes?.has(slug)),
      playerIndex,
      auto: true,
    };
  };

  const setPlayerIndex = (playerIndex: number | null) => {
    if (playerIndex === typeFilter.playerIndex) return;
    if (autoActive && playerIndex !== null) {
      onTypeFilterChange(autoFilterForPlayer(playerIndex));
      return;
    }
    onTypeFilterChange({
      types: autoActive ? [] : typeFilter.types,
      playerIndex,
    });
  };

  const clearAll = () => {
    onTypeFilterChange({
      types: [],
      playerIndex: playerNames.length === 1 ? 0 : null,
    });
  };

  const setAutoFilter = (enabled: boolean) => {
    const { playerIndex } = typeFilter;
    if (playerIndex === null) return;
    onTypeFilterChange(
      enabled ? autoFilterForPlayer(playerIndex) : { types: [], playerIndex },
    );
  };

  return (
    <div className="@container border-t border-gray-200 dark:border-gray-700 bg-gray-50/50 dark:bg-gray-800/30">
      {/* Toggle bar */}
      <button
        type="button"
        onClick={() => setExpanded(!expanded)}
        aria-expanded={expanded}
        aria-controls={expanded ? "box-filter-panel" : undefined}
        className={`flex w-full items-center justify-between px-4 py-2.5 text-xs font-semibold text-gray-600 dark:text-gray-400 hover:bg-gray-100/60 dark:hover:bg-gray-700/40 transition-colors ${focusRingClasses}`}
      >
        <span className="flex items-center gap-2">
          <FiFilter size={14} className="shrink-0" />
          {t("team.filtersTitle")}
          {hasActiveFilters && (
            <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[10px] font-bold tabular-nums bg-green-600 text-white">
              {activeCount}
            </span>
          )}
          <span
            className={`inline-flex h-5 w-5 items-center justify-center rounded-full transition-opacity ${
              hideHiddenLinks
                ? "bg-yellow-500 text-white opacity-100"
                : "opacity-0"
            }`}
            aria-hidden={!hideHiddenLinks}
            title={t("team.hideHiddenLinks")}
          >
            <FiEyeOff size={11} />
          </span>
        </span>
        {expanded ? (
          <FiChevronUp size={14} className="shrink-0" />
        ) : (
          <FiChevronDown size={14} className="shrink-0" />
        )}
      </button>

      {/* Filter panel */}
      {expanded && (
        <div
          id="box-filter-panel"
          role="region"
          aria-label={t("team.filtersTitle")}
          className="space-y-3 px-3 pb-3 pt-1 @lg:px-4"
        >
          {/* ── Row: Player + Hidden Links ── */}
          <div
            className={`grid gap-3 ${playerNames.length > 1 ? "@lg:grid-cols-2" : ""}`}
          >
            {/* ── Section: Player ── */}
            {playerNames.length > 1 && (
              <fieldset className="min-w-0 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-3">
                <legend className="px-1.5 text-[11px] font-bold uppercase tracking-wider text-gray-400 dark:text-gray-500">
                  {t("team.filterPlayerLabel")}
                </legend>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setPlayerIndex(null)}
                    aria-pressed={typeFilter.playerIndex === null}
                    className={`min-h-9 rounded-md border px-2.5 py-1 text-xs font-semibold wrap-anywhere transition-all ${focusRingClasses} ${
                      typeFilter.playerIndex === null
                        ? "bg-gray-800 text-white border-gray-800 dark:bg-gray-100 dark:text-gray-900 dark:border-gray-100 shadow-sm"
                        : "bg-white dark:bg-gray-700 text-gray-600 dark:text-gray-300 border-gray-300 dark:border-gray-600 hover:bg-gray-100 dark:hover:bg-gray-600"
                    }`}
                  >
                    {t("team.filterAllPlayers")}
                  </button>
                  {playerNames.map((name, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setPlayerIndex(idx)}
                      aria-pressed={typeFilter.playerIndex === idx}
                      className={`min-h-9 rounded-md border px-2.5 py-1 text-xs font-semibold wrap-anywhere transition-all ${focusRingClasses} ${
                        typeFilter.playerIndex === idx
                          ? "text-white border-transparent shadow-sm"
                          : "bg-white dark:bg-gray-700 text-gray-600 dark:text-gray-300 border-gray-300 dark:border-gray-600 hover:bg-gray-100 dark:hover:bg-gray-600"
                      }`}
                      style={
                        typeFilter.playerIndex === idx
                          ? {
                              backgroundColor: playerColors[idx] ?? "#4b5563",
                            }
                          : undefined
                      }
                    >
                      {name}
                    </button>
                  ))}
                </div>
              </fieldset>
            )}

            {/* ── Section: Hidden Links ── */}
            <fieldset className="min-w-0 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-3">
              <legend className="px-1.5 text-[11px] font-bold uppercase tracking-wider text-gray-400 dark:text-gray-500">
                {t("team.hiddenLinksSection")}
              </legend>
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    className={`text-sm ${
                      hasHiddenLinks
                        ? "text-gray-700 dark:text-gray-300"
                        : "text-gray-400 dark:text-gray-500"
                    }`}
                  >
                    {t("team.hideHiddenLinks")}
                  </span>
                  <div className="shrink-0">
                    <ToggleSwitch
                      id="hide-hidden-links-toggle"
                      checked={hideHiddenLinks}
                      onChange={onHideHiddenLinksChange}
                      ariaLabel={t("team.hideHiddenLinks")}
                      disabled={!hasHiddenLinks}
                    />
                  </div>
                </div>

                {onResetHiddenLinks && hasHiddenLinks && (
                  <button
                    type="button"
                    onClick={() => {
                      onResetHiddenLinks();
                      onHideHiddenLinksChange(false);
                    }}
                    className={`inline-flex min-h-9 items-center gap-1.5 rounded-md border border-gray-300 bg-white px-3 py-1.5 text-xs font-semibold text-gray-600 shadow-sm transition-colors hover:bg-gray-100 dark:border-gray-600 dark:bg-gray-700 dark:text-gray-300 dark:hover:bg-gray-600 ${focusRingClasses}`}
                  >
                    <FiX size={12} />
                    {t("team.resetHiddenLinks")}
                  </button>
                )}
              </div>
            </fieldset>
          </div>

          {/* ── Section: Types ── */}
          <fieldset className="min-w-0 rounded-lg border border-gray-200 bg-white p-3 dark:border-gray-700 dark:bg-gray-800">
            <legend className="px-1.5 text-[11px] font-bold uppercase tracking-wider text-gray-400 dark:text-gray-500">
              {t("team.filterByType")}
            </legend>
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
              <div className="flex items-center gap-1">
                <label
                  htmlFor="box-auto-type-filter"
                  className={`inline-flex min-h-10 items-center text-sm font-semibold ${
                    autoAvailable
                      ? "cursor-pointer text-gray-700 dark:text-gray-200"
                      : "text-gray-400 dark:text-gray-500"
                  }`}
                >
                  {t("team.autoTypeFilter")}
                </label>
                <ToggleSwitch
                  id="box-auto-type-filter"
                  checked={autoActive}
                  onChange={setAutoFilter}
                  disabled={!autoAvailable}
                  ariaDescribedBy="box-auto-type-filter-hint"
                />
              </div>
              {canClearFilters && (
                <button
                  type="button"
                  onClick={clearAll}
                  className={`inline-flex min-h-9 items-center gap-1.5 rounded-md border border-gray-300 bg-white px-3 py-1.5 text-xs font-semibold text-gray-600 shadow-sm transition-colors hover:bg-gray-100 dark:border-gray-600 dark:bg-gray-700 dark:text-gray-300 dark:hover:bg-gray-600 ${focusRingClasses}`}
                >
                  <FiX size={12} />
                  {t("team.clearFilters")}
                </button>
              )}
            </div>
            <p
              id="box-auto-type-filter-hint"
              className="mb-2 text-xs text-gray-600 dark:text-gray-400"
            >
              {t(
                !autoAvailable
                  ? "team.autoTypeFilterDisabledTooltip"
                  : playerNames.length === 1
                    ? "team.autoTypeFilterSoloHint"
                    : "team.autoTypeFilterTooltip",
              )}
            </p>
            <div className="flex flex-wrap gap-1">
              {ALL_TYPE_SLUGS.map((slug) => {
                const isSelected = typeFilter.types.includes(slug);
                return (
                  <button
                    key={slug}
                    type="button"
                    onClick={() => toggleType(slug)}
                    aria-pressed={isSelected}
                    className={`inline-flex min-h-8 min-w-8 items-center justify-center rounded px-1 transition-opacity ${focusRingClasses} ${
                      isSelected ? "opacity-100" : "opacity-60 hover:opacity-90"
                    }`}
                    title={slug}
                  >
                    <TypeBadge typeSlug={slug} selected={isSelected} />
                  </button>
                );
              })}
            </div>
          </fieldset>
        </div>
      )}
    </div>
  );
};

export default BoxFilters;
