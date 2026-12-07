import { WebSocket, type WebSocketServer } from "ws";

export interface EventPacket<T = unknown> {
  event: string;
  payload: T;
  timestamp: string;
}

export type EventListener<T = unknown> = (packet: EventPacket<T>) => void;

/**
 * Typed central EventBus for broadcasting real-time domain events
 * to WebSocket clients and internal subscribers.
 */
export class EventBus {
  private readonly clients = new Set<WebSocket>();
  private readonly listeners = new Map<string, Set<EventListener>>();

  registerClient(ws: WebSocket): void {
    this.clients.add(ws);
    ws.on("close", () => {
      this.clients.delete(ws);
    });
  }

  attachWebSocketServer(wss: WebSocketServer): void {
    wss.on("connection", (ws) => {
      this.registerClient(ws);
    });
  }

  on<T = unknown>(event: string, listener: EventListener<T>): () => void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    const wrapped = listener as EventListener;
    set.add(wrapped);
    return () => {
      set?.delete(wrapped);
    };
  }

  emit<T = unknown>(event: string, payload: T): void {
    const packet: EventPacket<T> = {
      event,
      payload,
      timestamp: new Date().toISOString(),
    };
    const serialized = JSON.stringify(packet);

    for (const ws of this.clients) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(serialized);
      }
    }

    const eventListeners = this.listeners.get(event);
    if (eventListeners) {
      for (const listener of eventListeners) {
        try {
          listener(packet);
        } catch {
          // Keep bus resilient if an internal listener throws
        }
      }
    }

    const wildcardListeners = this.listeners.get("*");
    if (wildcardListeners) {
      for (const listener of wildcardListeners) {
        try {
          listener(packet);
        } catch {
          // Keep bus resilient
        }
      }
    }
  }

  get clientCount(): number {
    return this.clients.size;
  }

  closeAll(): void {
    for (const ws of this.clients) {
      try {
        ws.close();
      } catch {
        // Ignore close errors
      }
    }
    this.clients.clear();
    this.listeners.clear();
  }
}
