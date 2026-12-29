import { useEffect, useState } from "react";
import { Link, Navigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import type { TrackerMeta } from "@/src/types/domain";
import TrackerPage from "@/src/components/pages/TrackerPage";
import { subscribeToTrackerMeta } from "@/src/services/repos/trackerRepository";
import { useAppSession } from "./AppSession";
import LoadingScreen from "./LoadingScreen";
import PageLayout from "@/src/components/layout/PageLayout";
import { isTrackerUuid } from "./trackerStorage";
import { resolveTrackerGame } from "@/src/services/trackerGame.ts";

/** Shows why the tracker route could not open and offers a way back home. */
function TrackerUnavailable({
  unsupportedGame = false,
}: {
  unsupportedGame?: boolean;
}) {
  const { t } = useTranslation();
  const message = unsupportedGame
    ? "app.unsupportedTrackerGame"
    : "app.trackerNotFound";
  return (
    <div className="min-h-screen flex items-center justify-center bg-[#f0f0f0] dark:bg-gray-900 text-gray-700 dark:text-gray-200 px-6 text-center">
      <PageLayout width="auth" showFooter={false}>
        <div className="w-full max-w-md flex flex-col items-center bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-6 sm:p-8 shadow-[6px_6px_0_0_rgba(31,41,55,0.25)] dark:shadow-[6px_6px_0_0_rgba(0,0,0,0.35)]">
          <p className="text-lg font-semibold">{t(`${message}.title`)}</p>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-2">
            {t(`${message}.description`)}
          </p>
          <Link
            to="/"
            className="mt-6 inline-flex items-center gap-2 rounded-md bg-green-600 px-4 py-2 text-sm font-semibold text-white hover:bg-green-700"
          >
            {t("common.overview")}
          </Link>
        </div>
      </PageLayout>
    </div>
  );
}

function ResolvedTrackerRoute({ trackerId }: { trackerId: string }) {
  const { user, userTrackersLoading, userTrackerIds, trackerMetas } =
    useAppSession();
  const isUserTracker = userTrackerIds.includes(trackerId);
  const [publicMeta, setPublicMeta] = useState<TrackerMeta | null | undefined>(
    undefined,
  );

  useEffect(() => {
    if (userTrackersLoading || isUserTracker) return;
    let cancelled = false;
    setPublicMeta(undefined);
    const unsubscribe = subscribeToTrackerMeta(
      trackerId,
      (meta) => {
        if (!cancelled) setPublicMeta(meta?.isPublic ? meta : null);
      },
      () => {
        if (!cancelled) setPublicMeta(null);
      },
    );
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [trackerId, userTrackersLoading, isUserTracker]);

  if (userTrackersLoading || (!isUserTracker && publicMeta === undefined))
    return <LoadingScreen />;
  const meta = isUserTracker ? trackerMetas[trackerId] : publicMeta;
  if (!meta) return user ? <TrackerUnavailable /> : <Navigate to="/" replace />;
  if (resolveTrackerGame(meta.gameVersionId).kind === "unknown") {
    return <TrackerUnavailable unsupportedGame />;
  }
  return <TrackerPage trackerId={trackerId} trackerMeta={meta} />;
}

export default function TrackerRoute() {
  const { trackerId } = useParams();
  if (!isTrackerUuid(trackerId ?? null)) return <TrackerUnavailable />;
  return <ResolvedTrackerRoute key={trackerId} trackerId={trackerId!} />;
}
