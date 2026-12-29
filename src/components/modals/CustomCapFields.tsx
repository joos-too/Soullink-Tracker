import { useId, useRef } from "react";
import { useTranslation } from "react-i18next";
import { FiArrowDown, FiArrowUp, FiPlus, FiX } from "react-icons/fi";
import {
  focusRingClasses,
  focusRingInputClasses,
} from "@/src/styles/focusRing.ts";

export interface CapDraft {
  id: number;
  name: string;
  level: string;
  location: string;
}

interface CustomCapFieldsProps {
  kind: "arena" | "rival";
  rows: CapDraft[];
  onChange: (rows: CapDraft[]) => void;
  disabled: boolean;
}

const blankCap = { name: "", level: "", location: "" };
export const initialArenaCaps: CapDraft[] = [{ id: 0, ...blankCap }];

/** Edits a list in the order in which the tracker will unlock its caps. */
export default function CustomCapFields({
  kind,
  rows,
  onChange,
  disabled,
}: CustomCapFieldsProps) {
  const { t } = useTranslation();
  const fieldsId = useId();
  const nextId = useRef(Math.max(0, ...rows.map(({ id }) => id)) + 1);
  const prefix = "modals.createTracker.customCaps";
  const fields =
    kind === "arena"
      ? ([
          { key: "name", label: "arenaName" },
          { key: "level", label: "level" },
        ] as const)
      : ([
          { key: "name", label: "rivalName" },
          { key: "location", label: "location" },
          { key: "level", label: "level" },
        ] as const);
  const iconClass = `p-1.5 rounded-md text-gray-600 dark:text-gray-300 enabled:hover:bg-gray-200 dark:enabled:hover:bg-gray-600 disabled:opacity-40 ${focusRingClasses}`;

  /** Moves a cap one slot while keeping its input identity. */
  const move = (index: number, direction: -1 | 1) => {
    const reordered = [...rows];
    const target = index + direction;
    [reordered[index], reordered[target]] = [
      reordered[target],
      reordered[index],
    ];
    onChange(reordered);
  };

  return (
    <fieldset disabled={disabled} className="space-y-2">
      <legend className="mb-1 text-sm font-semibold text-gray-700 dark:text-gray-200">
        {t(`${prefix}.${kind}`)}
      </legend>
      {rows.map((row, index) => (
        <div
          key={row.id}
          role="group"
          aria-label={t(`${prefix}.row`, { count: index + 1 })}
          className="rounded-md border border-gray-200 dark:border-gray-600 px-2 py-1.5"
        >
          <div className="flex items-start gap-2">
            {fields.map(({ key, label }) => {
              const id = `${fieldsId}-${row.id}-${key}`;
              return (
                <div
                  key={key}
                  className={
                    key === "level" ? "w-20 shrink-0" : "min-w-0 flex-1"
                  }
                >
                  <label
                    htmlFor={id}
                    className="block text-xs text-gray-700 dark:text-gray-200"
                  >
                    {t(`${prefix}.${label}`)}
                  </label>
                  <input
                    id={id}
                    value={row[key]}
                    required
                    onChange={(event) => {
                      const value = event.target.value;
                      onChange(
                        rows.map((entry) =>
                          entry.id === row.id
                            ? { ...entry, [key]: value }
                            : entry,
                        ),
                      );
                    }}
                    className={`w-full rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 px-2 py-1 text-sm dark:text-gray-100 ${focusRingInputClasses}`}
                  />
                </div>
              );
            })}
          </div>
          <div className="mt-1 flex justify-end">
            <button
              type="button"
              className={iconClass}
              disabled={index === 0}
              onClick={() => move(index, -1)}
              aria-label={t(`${prefix}.moveUp`)}
            >
              <FiArrowUp />
            </button>
            <button
              type="button"
              className={iconClass}
              disabled={index === rows.length - 1}
              onClick={() => move(index, 1)}
              aria-label={t(`${prefix}.moveDown`)}
            >
              <FiArrowDown />
            </button>
            <button
              type="button"
              className={iconClass}
              disabled={kind === "arena" && rows.length === 1}
              onClick={() =>
                onChange(rows.filter((entry) => entry.id !== row.id))
              }
              aria-label={t(`${prefix}.remove`)}
            >
              <FiX />
            </button>
          </div>
        </div>
      ))}
      <button
        type="button"
        className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-sm font-semibold text-green-700 dark:text-green-400 ${focusRingClasses}`}
        onClick={() =>
          onChange([...rows, { id: nextId.current++, ...blankCap }])
        }
      >
        <FiPlus />{" "}
        {t(`${prefix}.${kind === "arena" ? "addArena" : "addRival"}`)}
      </button>
    </fieldset>
  );
}
