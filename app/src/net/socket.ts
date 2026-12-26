import { io, Socket } from 'socket.io-client';

let sharedSocket: Socket | null = null;

export function getSocket(): Socket {
  if (!sharedSocket) {
    const envUrl = import.meta.env.VITE_SERVER_URL?.trim();
    const serverUrl =
      envUrl || (typeof window !== 'undefined' ? window.location.origin : undefined);
    sharedSocket = io(serverUrl, {
      // HTTP polling first -> instant mobile connect behind 4G/5G proxies -> upgrades cleanly to wss:// WebSocket!
      transports: ['polling', 'websocket'],
      autoConnect: true,
      timeout: 12000,
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 600,
      reconnectionDelayMax: 3000,
    });
  }
  return sharedSocket;
}
