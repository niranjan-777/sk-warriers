import { io, Socket } from 'socket.io-client';

let sharedSocket: Socket | null = null;

export function getSocket(): Socket {
  if (!sharedSocket) {
    const serverUrl = import.meta.env.VITE_SERVER_URL || undefined;
    sharedSocket = io(serverUrl, {
      // HTTP polling first -> instant mobile connect behind 4G/5G proxies -> upgrades to WebSocket cleanly!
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
