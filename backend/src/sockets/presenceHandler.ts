import { Server, Socket } from 'socket.io';
import { presenceManager } from '../services/presenceService';
import { prisma } from '../config/db';

export function registerPresenceHandlers(io: Server, socket: Socket) {
  const userId = socket.data.user?.id;
  const username = socket.data.user?.username;

  if (!userId) return;

  // Handle initialization on connect
  const handleConnect = async () => {
    // 1. Join user to their own personal room for direct events
    await socket.join(userId);

    // 2. Join a global 'lobby' room to monitor user list status changes
    await socket.join('lobby');

    // 3. Query all user's active rooms and join them
    try {
      const memberships = await prisma.roomMember.findMany({
        where: { userId },
        select: { roomId: true },
      });
      
      for (const member of memberships) {
        await socket.join(member.roomId);
      }
    } catch (err) {
      console.error('Error fetching memberships for socket join:', err);
    }

    // 4. Update presence status in manager
    const newlyOnline = await presenceManager.addUserSocket(userId, socket.id);
    if (newlyOnline) {
      console.log(`🟢 User online: ${username} (${userId})`);
      // Broadcast online status to the lobby
      socket.to('lobby').emit('user_presence_change', {
        userId,
        username,
        status: 'online',
        lastSeen: null,
      });
    }
  };

  // Handle session termination
  const handleDisconnect = async () => {
    const newlyOffline = await presenceManager.removeUserSocket(userId, socket.id);
    if (newlyOffline) {
      const now = new Date();
      console.log(`🔴 User offline: ${username} (${userId}) - Last seen: ${now.toISOString()}`);
      
      // Broadcast offline status with lastSeen timestamp to the lobby
      io.to('lobby').emit('user_presence_change', {
        userId,
        username,
        status: 'offline',
        lastSeen: now.toISOString(),
      });
    }
  };

  // Run connect flow
  handleConnect();

  // Listen for socket disconnect
  socket.on('disconnect', () => {
    handleDisconnect();
  });
}
