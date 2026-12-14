import { useEffect, useRef, useState } from 'react';
import { api } from '../api';

const ACTIVE_DELAY = 15_000;
const BACKGROUND_DELAY = 60_000;
const MAX_RETRY_DELAY = 120_000;

export function useReportReadyNotifications(enabled, accountId) {
  const [notifications, setNotifications] = useState([]);
  const [unavailable, setUnavailable] = useState(false);
  const refresh = useRef(null);

  useEffect(() => {
    setNotifications([]);
    setUnavailable(false);
    if (!enabled) return;

    const controller = new AbortController();
    let previous;
    let latestFinalisedAt = '';
    let audio;
    let pendingChime = false;
    let loading = false;
    let refreshQueued = false;
    let timer;
    let retryDelay = 0;
    let lastFinishedAt = 0;

    const playChime = () => {
      if (audio?.state !== 'running') return;
      pendingChime = false;
      [660, 880].forEach((frequency, index) => {
        const start = audio.currentTime + index * 0.16;
        const tone = audio.createOscillator();
        const volume = audio.createGain();
        tone.type = 'sine';
        tone.frequency.value = frequency;
        volume.gain.setValueAtTime(0.12, start);
        volume.gain.exponentialRampToValueAtTime(0.001, start + 0.2);
        tone.connect(volume).connect(audio.destination);
        tone.start(start);
        tone.stop(start + 0.2);
      });
    };

    const unlockAudio = () => {
      if (!window.AudioContext) return;
      audio ??= new window.AudioContext();
      audio.resume().then(() => {
        if (pendingChime && !controller.signal.aborted) playChime();
      }).catch(() => {});
    };

    const schedule = () => {
      window.clearTimeout(timer);
      const pollDelay = document.hidden ? BACKGROUND_DELAY : ACTIVE_DELAY;
      const delay = Math.max(pollDelay, retryDelay);
      timer = window.setTimeout(load, Math.max(0, lastFinishedAt + delay - Date.now()));
    };

    const load = async () => {
      if (controller.signal.aborted) return;
      if (loading) return;
      window.clearTimeout(timer);
      loading = true;
      try {
        const result = await api.getReportReadyNotifications(controller.signal);
        if (controller.signal.aborted) return;
        const rows = result.notifications;
        const current = new Set(rows.map((row) => `${row._id}:${row.finalisedAt}`));
        const hasNewReport = rows.some((row) =>
          row.finalisedAt >= latestFinalisedAt &&
          !previous?.has(`${row._id}:${row.finalisedAt}`)
        );
        if (previous && hasNewReport) {
          pendingChime = true;
          playChime();
        }
        if (rows[0]?.finalisedAt > latestFinalisedAt) latestFinalisedAt = rows[0].finalisedAt;
        previous = current;
        setNotifications(rows);
        setUnavailable(false);
        retryDelay = 0;
      } catch {
        if (!controller.signal.aborted) {
          setUnavailable(true);
          retryDelay = Math.min(retryDelay ? retryDelay * 2 : ACTIVE_DELAY * 2, MAX_RETRY_DELAY);
        }
      } finally {
        loading = false;
        lastFinishedAt = Date.now();
        if (!controller.signal.aborted && refreshQueued && !retryDelay) {
          refreshQueued = false;
          load();
        } else if (!controller.signal.aborted) {
          refreshQueued = false;
          schedule();
        }
      }
    };

    const handleVisibilityChange = () => {
      if (!loading) schedule();
    };

    refresh.current = () => {
      if (loading) refreshQueued = true;
      else load();
    };
    document.addEventListener('pointerdown', unlockAudio);
    document.addEventListener('keydown', unlockAudio);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    load();

    return () => {
      controller.abort();
      refresh.current = null;
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      document.removeEventListener('pointerdown', unlockAudio);
      document.removeEventListener('keydown', unlockAudio);
      audio?.close().catch(() => {});
    };
  }, [enabled, accountId]);

  return { notifications, unavailable, refresh };
}
