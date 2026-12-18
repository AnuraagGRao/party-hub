import { useCallback, useEffect, useRef, useState } from 'react';
import type { ClientMessage, ServerMessage, SfxCue } from '../../shared/protocol.ts';

export type RoomSyncPayload = Extract<ServerMessage, { type: 'ROOM_SYNC' }>;
export type StrokePreviewPayload = Extract<ServerMessage, { type: 'STROKE_PREVIEW' }>;
export type ReactionPayload = Extract<ServerMessage, { type: 'REACTION' }>;

export type ConnectionState = 'connecting' | 'connected' | 'reconnecting' | 'closed';

const TERMINAL_CLOSE_CODES = new Set([4000, 4001, 4003, 4004]);

interface UseRoomSocketOptions {
  roomCode: string | null;
  joinMessage: ClientMessage | null;
  onSfx?: (cues: SfxCue[]) => void;
  onKicked?: (reason: string) => void;
  onStrokePreview?: (preview: StrokePreviewPayload) => void;
  onTvArtGrant?: (payload: { grantToken: string; fromName: string }) => void;
  onReaction?: (payload: ReactionPayload) => void;
}

export function useRoomSocket({
  roomCode,
  joinMessage,
  onSfx,
  onKicked,
  onStrokePreview,
  onTvArtGrant,
  onReaction
}: UseRoomSocketOptions) {
  const [status, setStatus] = useState<ConnectionState>('connecting');
  const [sync, setSync] = useState<RoomSyncPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [rttMs, setRttMs] = useState<number | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const joinRef = useRef(joinMessage);
  const onSfxRef = useRef(onSfx);
  const onKickedRef = useRef(onKicked);
  const onStrokePreviewRef = useRef(onStrokePreview);
  const onTvArtGrantRef = useRef(onTvArtGrant);
  const onReactionRef = useRef(onReaction);
  joinRef.current = joinMessage;
  onSfxRef.current = onSfx;
  onKickedRef.current = onKicked;
  onStrokePreviewRef.current = onStrokePreview;
  onTvArtGrantRef.current = onTvArtGrant;
  onReactionRef.current = onReaction;

  useEffect(() => {
    if (!roomCode || !joinRef.current) return;
    let unmounted = false;
    let attempt = 0;
    let reconnectTimer: number | null = null;
    let pingTimer: number | null = null;
    let pongDeadlineTimer: number | null = null;
    let syncWatchdogTimer: number | null = null;
    let gotSyncOnThisSocket = false;
    let pingSentAt = 0;

    const clearTimers = () => {
      if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      if (pingTimer) {
        clearInterval(pingTimer);
        pingTimer = null;
      }
      if (pongDeadlineTimer) {
        clearTimeout(pongDeadlineTimer);
        pongDeadlineTimer = null;
      }
      if (syncWatchdogTimer) {
        clearTimeout(syncWatchdogTimer);
        syncWatchdogTimer = null;
      }
    };

    const sendWakePing = (ws: WebSocket) => {
      if (ws.readyState !== WebSocket.OPEN) return;
      pingSentAt = performance.now();
      ws.send('ping');
      if (pongDeadlineTimer) clearTimeout(pongDeadlineTimer);
      pongDeadlineTimer = window.setTimeout(() => {
        // Half-open zombie socket (common after iOS lock) -> force reconnect
        if (wsRef.current === ws && ws.readyState === WebSocket.OPEN) {
          ws.close(4999, 'Heartbeat timeout');
        }
      }, 2000);
    };

    const connect = () => {
      if (unmounted) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${proto}//${window.location.host}/ws/${roomCode}`;
      const ws = new WebSocket(url);
      wsRef.current = ws;

      ws.onopen = () => {
        if (unmounted) return;
        attempt = 0;
        gotSyncOnThisSocket = false;
        setStatus('connected');
        setError(null);
        if (joinRef.current) {
          ws.send(JSON.stringify(joinRef.current));
        }
        // Watchdog: if initial ROOM_SYNC never arrives within 8s, force reconnect
        if (syncWatchdogTimer) clearTimeout(syncWatchdogTimer);
        syncWatchdogTimer = window.setTimeout(() => {
          if (!gotSyncOnThisSocket && wsRef.current === ws && ws.readyState === WebSocket.OPEN) {
            ws.close(4998, 'Initial sync timeout');
          }
        }, 8000);
        // Static 'ping' hits DO setWebSocketAutoResponse without waking isolate
        pingTimer = window.setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            pingSentAt = performance.now();
            ws.send('ping');
          }
        }, 25000);
      };

      ws.onmessage = (event) => {
        if (unmounted) return;
        if (event.data === 'pong') {
          if (pongDeadlineTimer) {
            clearTimeout(pongDeadlineTimer);
            pongDeadlineTimer = null;
          }
          if (pingSentAt > 0) {
            setRttMs(Math.round(performance.now() - pingSentAt));
            pingSentAt = 0;
          }
          return;
        }
        try {
          const msg = JSON.parse(event.data) as ServerMessage;
          if (msg.type === 'ROOM_SYNC') {
            gotSyncOnThisSocket = true;
            if (syncWatchdogTimer) {
              clearTimeout(syncWatchdogTimer);
              syncWatchdogTimer = null;
            }
            setSync(msg);
          } else if (msg.type === 'SFX_EVENTS') {
            onSfxRef.current?.(msg.cues);
          } else if (msg.type === 'STROKE_PREVIEW') {
            onStrokePreviewRef.current?.(msg);
          } else if (msg.type === 'TV_ART_GRANT') {
            onTvArtGrantRef.current?.({
              grantToken: msg.grantToken,
              fromName: msg.fromName
            });
          } else if (msg.type === 'REACTION') {
            onReactionRef.current?.(msg);
          } else if (msg.type === 'ERROR') {
            setError(msg.message);
          } else if (msg.type === 'KICKED') {
            setStatus('closed');
            onKickedRef.current?.(msg.reason);
          }
        } catch {
          // ignore malformed frames
        }
      };

      ws.onclose = (ev) => {
        if (pingTimer) {
          clearInterval(pingTimer);
          pingTimer = null;
        }
        if (pongDeadlineTimer) {
          clearTimeout(pongDeadlineTimer);
          pongDeadlineTimer = null;
        }
        if (unmounted) return;

        if (TERMINAL_CLOSE_CODES.has(ev.code)) {
          setStatus('closed');
          if (ev.code === 4001) {
            setError('Session replaced by another open tab or device.');
          } else if (ev.code === 4004) {
            setError('Room expired or does not exist.');
          }
          return;
        }

        setStatus('reconnecting');
        const base = Math.min(10000, 500 * Math.pow(1.6, attempt));
        attempt++;
        const jitter = base * (0.65 + Math.random() * 0.7);
        reconnectTimer = window.setTimeout(connect, Math.round(jitter));
      };
    };

    const handleWake = () => {
      if (document.visibilityState === 'hidden') return;
      const ws = wsRef.current;
      if (!ws || ws.readyState === WebSocket.CLOSED) {
        clearTimers();
        connect();
        return;
      }
      if (ws.readyState === WebSocket.OPEN) {
        sendWakePing(ws);
      }
    };

    setStatus('connecting');
    connect();
    document.addEventListener('visibilitychange', handleWake);
    window.addEventListener('online', handleWake);

    return () => {
      unmounted = true;
      document.removeEventListener('visibilitychange', handleWake);
      window.removeEventListener('online', handleWake);
      clearTimers();
      wsRef.current?.close(1000, 'Component unmounted');
      wsRef.current = null;
    };
  }, [roomCode]);

  const send = useCallback((msg: ClientMessage) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
    }
  }, []);

  const clearError = useCallback(() => setError(null), []);

  return { status, sync, error, rttMs, send, clearError };
}
