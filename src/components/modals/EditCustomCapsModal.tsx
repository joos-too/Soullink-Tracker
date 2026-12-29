import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { useFocusTrap } from "@/src/hooks/useFocusTrap.ts";
import type { CustomCapDefinitions } from "@/src/services/customTrackerCaps.ts";
import { hasValidCustomCaps } from "@/src/services/init.ts";
import { TrackerStateConflictError } from "@/src/services/repos/trackerRepository.ts";
import { focusRingClasses } from "@/src/styles/focusRing.ts";
import CustomCapFields from "./CustomCapFields.tsx";

interface EditCustomCapsModalProps {
  caps: CustomCapDefinitions;
  onClose: () => void;
  onSave: (
    original: CustomCapDefinitions,
    edited: CustomCapDefinitions,
  ) => Promise<void>;
}

/** Keeps cap edits in a draft until the user confirms the complete list. */
export default function EditCustomCapsModal({
  caps,
  onClose,
  onSave,
}: EditCustomCapsModalProps) {
  const { t } = useTranslation();
  const titleId = useId();
  const [original] = useState(caps);
  const [arenas, setArenas] = useState(() =>
    original.levelCaps.map(({ id, arena, level }) => ({
      id,
      name: arena,
      level,
      location: "",
    })),
  );
  const [rivals, setRivals] = useState(() =>
    original.rivalCaps.map(({ id, rival, level, location }) => ({
      id,
      name: rival,
      level,
      location,
    })),
  );
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");
  const { containerRef } = useFocusTrap(true, () => {
    if (!isSaving) onClose();
  });

  /** Normalizes and validates the draft before starting the save. */
  const handleSubmit = async (event: React.SubmitEvent) => {
    event.preventDefault();
    if (isSaving) return;
    const edited = {
      levelCaps: arenas.map(({ id, name, level }) => ({
        id,
        arena: name.trim(),
        level: level.trim(),
      })),
      rivalCaps: rivals.map(({ id, name, level, location }) => ({
        id,
        rival: name.trim(),
        level: level.trim(),
        location: location.trim(),
      })),
    };
    if (!hasValidCustomCaps(edited)) {
      setError(t("modals.createTracker.customCaps.required"));
      return;
    }

    setError("");
    setIsSaving(true);
    try {
      await onSave(original, edited);
      onClose();
    } catch (saveError) {
      setError(
        t(
          saveError instanceof TrackerStateConflictError
            ? "modals.editCustomCaps.conflict"
            : "modals.editCustomCaps.saveError",
        ),
      );
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4">
      <div
        ref={containerRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-busy={isSaving}
        tabIndex={-1}
        className="w-full max-w-lg rounded-xl border border-gray-200 bg-white shadow-2xl dark:border-gray-700 dark:bg-gray-800"
      >
        <form onSubmit={handleSubmit}>
          <h2
            id={titleId}
            className="border-b border-gray-200 px-5 py-4 text-xl font-semibold text-gray-900 dark:border-gray-700 dark:text-gray-100"
          >
            {t("modals.editCustomCaps.title")}
          </h2>
          <div className="max-h-[60dvh] space-y-4 overflow-auto px-5 py-4 custom-scrollbar">
            <p className="text-sm text-gray-600 dark:text-gray-300">
              {t("modals.editCustomCaps.progress")}
            </p>
            <CustomCapFields
              kind="arena"
              rows={arenas}
              onChange={setArenas}
              disabled={isSaving}
            />
            <CustomCapFields
              kind="rival"
              rows={rivals}
              onChange={setRivals}
              disabled={isSaving}
            />
          </div>
          <footer className="border-t border-gray-200 px-5 py-4 dark:border-gray-700">
            {error && (
              <p
                role="alert"
                className="mb-3 text-sm text-red-600 dark:text-red-400"
              >
                {error}
              </p>
            )}
            <div className="flex justify-end gap-3">
              <button
                type="button"
                disabled={isSaving}
                onClick={onClose}
                className={`rounded-md border border-gray-300 px-4 py-2 text-sm text-gray-700 disabled:opacity-50 dark:border-gray-600 dark:text-gray-200 ${focusRingClasses}`}
              >
                {t("common.cancel")}
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className={`rounded-md bg-green-700 px-4 py-2 text-sm font-semibold text-white enabled:hover:bg-green-800 disabled:opacity-50 ${focusRingClasses}`}
              >
                {t(isSaving ? "modals.editCustomCaps.saving" : "common.save")}
              </button>
            </div>
          </footer>
        </form>
      </div>
    </div>
  );
}
