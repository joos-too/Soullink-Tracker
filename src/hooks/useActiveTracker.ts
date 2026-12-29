import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import type { AppState } from "@/src/types/domain";
import { createInitialState } from "@/src/services/init.ts";
import {
  applyCustomCapDefinitions,
  getCustomCapDefinitions,
  type CustomCapDefinitions,
} from "@/src/services/customTrackerCaps.ts";
import {
  acceptTrackerStateSnapshot,
  fetchTrackerStateSnapshot,
  getTrackerState,
  saveTrackerState,
  subscribeToTrackerState,
  TrackerStateConflictError,
} from "@/src/services/repos/trackerRepository.ts";

export type TrackerRealtimeStatus =
  | "idle"
  | "connecting"
  | "connected"
  | "disconnected"
  | "resyncing"
  | "resync-error";

export interface UseActiveTrackerOptions {
  activeTrackerId: string | null;
  userId?: string;
  gameVersionId?: string;
  canLoad: boolean;
  canWrite: boolean;
  data: AppState;
  setData: Dispatch<SetStateAction<AppState>>;
  debounceMs: number;
}

export interface ActiveTrackerController {
  dataLoaded: boolean;
  loadError: boolean;
  stateConflict: boolean;
  realtimeStatus: TrackerRealtimeStatus;
  reloadAfterConflict: () => Promise<void>;
  retryRealtimeSync: () => void;
  discardPendingWrites: () => void;
  saveEditedCustomCaps: (
    original: CustomCapDefinitions,
    edited: CustomCapDefinitions,
  ) => Promise<void>;
}

export const useActiveTracker = ({
  activeTrackerId,
  userId,
  gameVersionId,
  canLoad,
  canWrite,
  data,
  setData,
  debounceMs,
}: UseActiveTrackerOptions): ActiveTrackerController => {
  const [dataLoaded, setDataLoaded] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [stateConflict, setStateConflict] = useState(false);
  const [realtimeStatus, setRealtimeStatus] =
    useState<TrackerRealtimeStatus>("idle");
  const skipNextWriteRef = useRef(false);
  const pendingWriteRef = useRef<Promise<void>>(Promise.resolve());
  const pendingWriteTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
  const writeSessionRef = useRef(0);
  const isHydratingRef = useRef(true);
  const pendingWriteTaskRef = useRef<(() => void) | null>(null);
  const dirtyRef = useRef(false);
  const editVersionRef = useRef(0);
  const stateConflictRef = useRef(false);
  const saveFailedRef = useRef(false);
  const realtimeAttemptRef = useRef(0);
  const restartRealtimeRef = useRef<(() => void) | null>(null);
  const latestDataRef = useRef(data);
  latestDataRef.current = data;
  const canWriteRef = useRef(canWrite);
  canWriteRef.current = canWrite;

  const clearPendingWriteTimer = useCallback(() => {
    if (!pendingWriteTimerRef.current) return;
    clearTimeout(pendingWriteTimerRef.current);
    pendingWriteTimerRef.current = null;
  }, []);

  const discardPendingWrites = useCallback(() => {
    clearPendingWriteTimer();
    pendingWriteTaskRef.current = null;
    dirtyRef.current = false;
  }, [clearPendingWriteTimer]);

  const flushPendingWrite = useCallback(() => {
    clearPendingWriteTimer();
    const task = pendingWriteTaskRef.current;
    pendingWriteTaskRef.current = null;
    task?.();
  }, [clearPendingWriteTimer]);

  /** Saves the confirmed edit after earlier autosaves and before accepting realtime snapshots. */
  const saveEditedCustomCaps = useCallback(
    async (original: CustomCapDefinitions, edited: CustomCapDefinitions) => {
      if (!activeTrackerId || !canWriteRef.current) {
        throw new Error("Tracker cap editing is unavailable.");
      }

      const session = writeSessionRef.current;
      flushPendingWrite();
      await pendingWriteRef.current;
      if (session !== writeSessionRef.current || !canWriteRef.current) {
        throw new Error("The tracker has unsaved changes.");
      }
      if (
        stateConflictRef.current ||
        JSON.stringify(getCustomCapDefinitions(latestDataRef.current)) !==
          JSON.stringify(original)
      ) {
        throw new TrackerStateConflictError();
      }
      if (dirtyRef.current) throw new Error("The tracker has unsaved changes.");
      if (JSON.stringify(original) === JSON.stringify(edited)) return;

      const nextState = applyCustomCapDefinitions(
        latestDataRef.current,
        edited,
      );
      editVersionRef.current += 1;
      dirtyRef.current = true;
      const write = saveTrackerState(activeTrackerId, nextState, true);
      pendingWriteRef.current = write.catch(() => {});
      try {
        await write;
        if (session === writeSessionRef.current) {
          skipNextWriteRef.current = true;
          setData(nextState);
        }
      } catch (error) {
        if (
          error instanceof TrackerStateConflictError &&
          session === writeSessionRef.current
        ) {
          stateConflictRef.current = true;
          setStateConflict(true);
        }
        throw error;
      } finally {
        if (session === writeSessionRef.current) dirtyRef.current = false;
      }
    },
    [activeTrackerId, flushPendingWrite, setData],
  );

  const enqueueSave = useCallback(
    (
      trackerId: string,
      stateToPersist: AppState,
      session: number,
      editVersion: number,
    ) => {
      pendingWriteRef.current = pendingWriteRef.current
        .then(async () => {
          if (stateConflictRef.current) return;
          await saveTrackerState(trackerId, stateToPersist);
          if (
            writeSessionRef.current === session &&
            editVersionRef.current === editVersion
          ) {
            dirtyRef.current = false;
            saveFailedRef.current = false;
          }
        })
        .catch((error) => {
          if (
            error instanceof TrackerStateConflictError &&
            writeSessionRef.current === session
          ) {
            stateConflictRef.current = true;
            setStateConflict(true);
            return;
          }
          if (writeSessionRef.current === session) saveFailedRef.current = true;
          console.error("Tracker state write failed", error);
        });
    },
    [],
  );

  // Route navigation unmounts the editor. Persist its last debounced edit before
  // the subscription and autosave effects clean up. Delete/leave discard it first.
  useEffect(
    () => () => {
      flushPendingWrite();
    },
    [flushPendingWrite],
  );

  const reloadAfterConflict = useCallback(async () => {
    if (!activeTrackerId) return;
    const attempt = ++realtimeAttemptRef.current;
    try {
      await pendingWriteRef.current;
      const snapshot = await fetchTrackerStateSnapshot(activeTrackerId);
      if (attempt !== realtimeAttemptRef.current) return;
      if (snapshot) {
        acceptTrackerStateSnapshot(activeTrackerId, snapshot);
        skipNextWriteRef.current = true;
        dirtyRef.current = false;
        saveFailedRef.current = false;
        setData(snapshot.state);
      } else {
        throw new Error("Tracker state was not found.");
      }
      stateConflictRef.current = false;
      setStateConflict(false);
    } catch (error) {
      console.error("Failed to reload tracker after state conflict", error);
    }
  }, [activeTrackerId, setData]);

  const reconcileTracker = useCallback(
    async (trackerId: string, session: number, attempt: number) => {
      setRealtimeStatus("resyncing");
      const hadPendingTask = pendingWriteTaskRef.current !== null;
      flushPendingWrite();
      await pendingWriteRef.current;
      if (
        writeSessionRef.current !== session ||
        realtimeAttemptRef.current !== attempt
      )
        return;

      // A failed offline save has already consumed its debounce task. Retry
      // the latest local state here, for both SUBSCRIBED and manual retry.
      if (
        !hadPendingTask &&
        dirtyRef.current &&
        canWriteRef.current &&
        !stateConflictRef.current
      ) {
        clearPendingWriteTimer();
        pendingWriteTaskRef.current = null;
        enqueueSave(
          trackerId,
          latestDataRef.current,
          session,
          editVersionRef.current,
        );
        await pendingWriteRef.current;
        if (
          writeSessionRef.current !== session ||
          realtimeAttemptRef.current !== attempt
        )
          return;
      }
      if (stateConflictRef.current) {
        setRealtimeStatus("connected");
        return;
      }
      if (saveFailedRef.current) {
        setRealtimeStatus("resync-error");
        return;
      }
      if (dirtyRef.current) {
        // New edits made while awaiting a save remain owned by autosave.
        setRealtimeStatus("connected");
        return;
      }

      const versionBeforeFetch = editVersionRef.current;
      try {
        const snapshot = await fetchTrackerStateSnapshot(trackerId);
        if (
          writeSessionRef.current !== session ||
          realtimeAttemptRef.current !== attempt
        )
          return;
        if (editVersionRef.current !== versionBeforeFetch || dirtyRef.current) {
          setRealtimeStatus("connected");
          return;
        }
        if (snapshot) {
          acceptTrackerStateSnapshot(trackerId, snapshot);
          skipNextWriteRef.current = true;
          setData(snapshot.state);
          isHydratingRef.current = false;
          setDataLoaded(true);
          setLoadError(false);
        } else {
          throw new Error("Tracker state was not found.");
        }
        setRealtimeStatus("connected");
      } catch (error) {
        if (
          writeSessionRef.current !== session ||
          realtimeAttemptRef.current !== attempt
        )
          return;
        console.error("Failed to resynchronize tracker", error);
        setLoadError(true);
        setRealtimeStatus("resync-error");
      }
    },
    [flushPendingWrite, clearPendingWriteTimer, enqueueSave, setData],
  );

  const retryRealtimeSync = useCallback(() => {
    if (!activeTrackerId) return;
    if (realtimeStatus === "disconnected") {
      restartRealtimeRef.current?.();
      return;
    }
    const attempt = ++realtimeAttemptRef.current;
    void reconcileTracker(activeTrackerId, writeSessionRef.current, attempt);
  }, [activeTrackerId, reconcileTracker, realtimeStatus]);

  useEffect(() => {
    isHydratingRef.current = true;
    setLoadError(false);

    if (!canLoad) {
      setData(createInitialState());
      setDataLoaded(false);
      isHydratingRef.current = false;
      setRealtimeStatus("idle");
      return;
    }

    if (!activeTrackerId) {
      setData(createInitialState());
      setDataLoaded(true);
      isHydratingRef.current = false;
      setRealtimeStatus("idle");
      return;
    }

    setRealtimeStatus("connecting");

    let unsubscribe: (() => void) | undefined;
    let cancelled = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let subscriptionGeneration = 0;
    let retryCount = 0;
    const clearReconnectTimer = () => {
      if (reconnectTimer !== null) clearTimeout(reconnectTimer);
      reconnectTimer = null;
    };
    const scheduleReconnect = () => {
      if (reconnectTimer !== null) return;
      const delay = Math.min(15_000 * 2 ** retryCount, 60_000);
      reconnectTimer = setTimeout(() => {
        if (cancelled) return;
        reconnectTimer = null;
        setRealtimeStatus("disconnected");
        retryCount = Math.min(retryCount + 1, 2);
        startSubscription();
      }, delay);
    };
    const startSubscription = () => {
      if (cancelled) return;
      realtimeAttemptRef.current += 1;
      clearReconnectTimer();
      unsubscribe?.();
      unsubscribe = undefined;
      const generation = ++subscriptionGeneration;
      scheduleReconnect();
      try {
        unsubscribe = subscribeToTrackerState(
          activeTrackerId,
          (liveState) => {
            if (cancelled || generation !== subscriptionGeneration) return;
            if (dirtyRef.current || stateConflictRef.current) return false;
            if (liveState) {
              skipNextWriteRef.current = true;
              setData(liveState);
            } else {
              setLoadError(true);
              setDataLoaded(false);
              isHydratingRef.current = true;
              return false;
            }
            markInitialSnapshot();
            return true;
          },
          (error) => {
            if (cancelled || generation !== subscriptionGeneration) return;
            console.error("Tracker state listener error", error);
            setLoadError(true);
            setRealtimeStatus("resync-error");
          },
          (status, error) => {
            if (cancelled || generation !== subscriptionGeneration) return;
            if (status === "disconnected") {
              realtimeAttemptRef.current += 1;
              if (error)
                console.error("Tracker realtime connection lost", error);
              setRealtimeStatus("disconnected");
              scheduleReconnect();
              return;
            }
            clearReconnectTimer();
            retryCount = 0;
            const attempt = ++realtimeAttemptRef.current;
            void reconcileTracker(
              activeTrackerId,
              writeSessionRef.current,
              attempt,
            );
          },
        );
      } catch (error) {
        console.error("Tracker realtime subscription failed", error);
        setRealtimeStatus("disconnected");
      }
    };
    const restartSubscription = () => {
      retryCount = 0;
      setRealtimeStatus("connecting");
      startSubscription();
    };
    const markInitialSnapshot = () => {
      if (cancelled) return;
      isHydratingRef.current = false;
      setDataLoaded(true);
      setLoadError(false);
    };

    void (async () => {
      try {
        const storedState = await getTrackerState(activeTrackerId);
        if (cancelled) return;
        if (storedState) {
          skipNextWriteRef.current = true;
          dirtyRef.current = false;
          setData(storedState);
        } else {
          throw new Error("Tracker state was not found.");
        }
        markInitialSnapshot();
      } catch (error) {
        if (cancelled) return;
        console.error("Tracker state fetch failed", error);
        setLoadError(true);
        setRealtimeStatus("resync-error");
      } finally {
        if (!cancelled) {
          restartRealtimeRef.current = restartSubscription;
          startSubscription();
        }
      }
    })();

    return () => {
      realtimeAttemptRef.current += 1;
      cancelled = true;
      clearReconnectTimer();
      if (restartRealtimeRef.current === restartSubscription)
        restartRealtimeRef.current = null;
      unsubscribe?.();
      isHydratingRef.current = true;
      setDataLoaded(false);
    };
  }, [activeTrackerId, canLoad, gameVersionId, reconcileTracker, setData]);

  useEffect(() => {
    writeSessionRef.current += 1;
    discardPendingWrites();
    pendingWriteRef.current = Promise.resolve();
    dirtyRef.current = false;
    saveFailedRef.current = false;
    stateConflictRef.current = false;
    realtimeAttemptRef.current += 1;
    setStateConflict(false);
  }, [activeTrackerId, discardPendingWrites, userId]);

  useEffect(() => {
    if (
      !canWrite ||
      !dataLoaded ||
      !activeTrackerId ||
      isHydratingRef.current ||
      stateConflict
    ) {
      return;
    }

    if (skipNextWriteRef.current) {
      skipNextWriteRef.current = false;
      return;
    }

    clearPendingWriteTimer();
    dirtyRef.current = true;
    saveFailedRef.current = false;
    const editVersion = ++editVersionRef.current;
    const trackerId = activeTrackerId;
    const session = writeSessionRef.current;
    const stateToPersist = data;

    pendingWriteTaskRef.current = () => {
      enqueueSave(trackerId, stateToPersist, session, editVersion);
    };
    pendingWriteTimerRef.current = setTimeout(() => {
      pendingWriteTimerRef.current = null;
      pendingWriteTaskRef.current?.();
      pendingWriteTaskRef.current = null;
    }, debounceMs);

    return () => {
      clearPendingWriteTimer();
      pendingWriteTaskRef.current = null;
    };
  }, [
    activeTrackerId,
    canWrite,
    clearPendingWriteTimer,
    discardPendingWrites,
    data,
    dataLoaded,
    debounceMs,
    enqueueSave,
    stateConflict,
  ]);

  return {
    dataLoaded,
    loadError,
    realtimeStatus,
    stateConflict,
    reloadAfterConflict,
    retryRealtimeSync,
    discardPendingWrites,
    saveEditedCustomCaps,
  };
};
