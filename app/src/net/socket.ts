import { io, Socket } from 'socket.io-client';

let sharedSocket: Socket | null = null;

export function getSocket(): Socket {
  if (!sharedSocket) {
    // Same-origin in production or via Vite dev proxy (/socket.io)
    const serverUrl = import.meta.env.VITE_SERVER_URL || undefined;
    sharedSocket = io(serverUrl, {
      transports: ['websocket', 'polling'],
      autoConnect: true,
      reconnection: true,
      reconnectionAttempts: 12,
      reconnectionDelay: 600,
    });
  }
  return sharedSocket;
}
