import { createClient } from 'redis';

export interface PresenceState {
  status: 'online' | 'offline';
  lastSeen: Date | null;
}

export interface IPresenceManager {
  name: string;
  addUserSocket(userId: string, socketId: string): Promise<boolean>; // returns true if newly online
  removeUserSocket(userId: string, socketId: string): Promise<boolean>; // returns true if newly offline
  getUserPresence(userId: string): Promise<PresenceState>;
  getUserSockets(userId: string): Promise<string[]>;
  clearUserSockets(userId: string): Promise<void>;
}

// -------------------------------------------------------------
// REDIS PRESENCE MANAGER (Production Grade)
// -------------------------------------------------------------
class RedisPresenceManager implements IPresenceManager {
  name = 'RedisPresence';
  private client: ReturnType<typeof createClient>;

  constructor(client: any) {
    this.client = client;
  }

  async addUserSocket(userId: string, socketId: string): Promise<boolean> {
    const socketsKey = `user:sockets:${userId}`;
    const statusKey = `user:presence:${userId}`;
    const lastSeenKey = `user:last_seen:${userId}`;

    // Add socket to user's set of active connections
    const added = await this.client.sAdd(socketsKey, socketId);
    const totalSockets = await this.client.sCard(socketsKey);

    // If socket card is 1, this user was offline and is now online
    if (totalSockets === 1) {
      await this.client.set(statusKey, 'online');
      await this.client.del(lastSeenKey);
      return true; // Newly online
    }
    return false;
  }

  async removeUserSocket(userId: string, socketId: string): Promise<boolean> {
    const socketsKey = `user:sockets:${userId}`;
    const statusKey = `user:presence:${userId}`;
    const lastSeenKey = `user:last_seen:${userId}`;

    await this.client.sRem(socketsKey, socketId);
    const totalSockets = await this.client.sCard(socketsKey);

    // If active sockets count is 0, user is fully offline
    if (totalSockets === 0) {
      await this.client.set(statusKey, 'offline');
      await this.client.set(lastSeenKey, new Date().toISOString());
      return true; // Newly offline
    }
    return false;
  }

  async getUserPresence(userId: string): Promise<PresenceState> {
    const statusKey = `user:presence:${userId}`;
    const lastSeenKey = `user:last_seen:${userId}`;

    const status = await this.client.get(statusKey);
    const lastSeenStr = await this.client.get(lastSeenKey);

    return {
      status: (status as 'online' | 'offline') || 'offline',
      lastSeen: lastSeenStr ? new Date(lastSeenStr) : null,
    };
  }

  async getUserSockets(userId: string): Promise<string[]> {
    const socketsKey = `user:sockets:${userId}`;
    return await this.client.sMembers(socketsKey);
  }

  async clearUserSockets(userId: string): Promise<void> {
    const socketsKey = `user:sockets:${userId}`;
    const statusKey = `user:presence:${userId}`;
    const lastSeenKey = `user:last_seen:${userId}`;

    await this.client.del(socketsKey);
    await this.client.set(statusKey, 'offline');
    await this.client.set(lastSeenKey, new Date().toISOString());
  }
}

// -------------------------------------------------------------
// IN-MEMORY PRESENCE MANAGER (Graceful Fallback)
// -------------------------------------------------------------
class MemoryPresenceManager implements IPresenceManager {
  name = 'InMemoryPresence';
  private userSockets = new Map<string, Set<string>>();
  private lastSeenMap = new Map<string, Date>();

  async addUserSocket(userId: string, socketId: string): Promise<boolean> {
    if (!this.userSockets.has(userId)) {
      this.userSockets.set(userId, new Set());
    }
    const sockets = this.userSockets.get(userId)!;
    const wasOffline = sockets.size === 0;

    sockets.add(socketId);
    if (wasOffline) {
      this.lastSeenMap.delete(userId);
      return true; // Newly online
    }
    return false;
  }

  async removeUserSocket(userId: string, socketId: string): Promise<boolean> {
    const sockets = this.userSockets.get(userId);
    if (!sockets) return false;

    sockets.delete(socketId);
    if (sockets.size === 0) {
      this.lastSeenMap.set(userId, new Date());
      return true; // Newly offline
    }
    return false;
  }

  async getUserPresence(userId: string): Promise<PresenceState> {
    const sockets = this.userSockets.get(userId);
    const isOnline = sockets && sockets.size > 0;
    const lastSeen = this.lastSeenMap.get(userId) || null;

    return {
      status: isOnline ? 'online' : 'offline',
      lastSeen: isOnline ? null : lastSeen,
    };
  }

  async getUserSockets(userId: string): Promise<string[]> {
    const sockets = this.userSockets.get(userId);
    return sockets ? Array.from(sockets) : [];
  }

  async clearUserSockets(userId: string): Promise<void> {
    this.userSockets.delete(userId);
    this.lastSeenMap.set(userId, new Date());
  }
}

// -------------------------------------------------------------
// MANAGER INITIALIZATION & EXPORT
// -------------------------------------------------------------
let presenceManager: IPresenceManager = new MemoryPresenceManager();
const redisUrl = process.env.REDIS_URL || 'redis://localhost:6379';

export async function initializePresence(): Promise<IPresenceManager> {
  console.log('⚡ Presence Engine: Initializing connection...');
  try {
    const client = createClient({
      url: redisUrl,
      socket: {
        reconnectStrategy: () => {
          // End reconnect attempts immediately to let fallback happen
          return new Error('Connection refused');
        },
        connectTimeout: 1000, // 1 second timeout
      },
    });
    
    // Attempt connection with timeout
    client.on('error', (err) => {
      // Catch socket/initial connection issues
    });

    await client.connect();
    console.log('✅ Presence Engine: Connected to Redis successfully.');
    presenceManager = new RedisPresenceManager(client);
  } catch (error) {
    console.warn(
      '⚠️ Presence Engine: Failed to connect to Redis. Falling back to In-Memory presence tracking.'
    );
    console.warn(
      '👉 Note: Redis presence is mandatory in production, but in-memory works perfectly for local development.'
    );
    presenceManager = new MemoryPresenceManager();
  }
  return presenceManager;
}

export { presenceManager };
