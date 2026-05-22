import { Server, Socket } from 'socket.io';
import { prisma } from '../config/db';
import { presenceManager } from '../services/presenceService';

export function registerChatHandlers(io: Server, socket: Socket) {
  const userId = socket.data.user?.id;
  const username = socket.data.user?.username;

  if (!userId) return;

  // -------------------------------------------------------------
  // EVENT: SEND MESSAGE
  // -------------------------------------------------------------
  socket.on(
    'send_message',
    async (payload: {
      roomId: string;
      content: string;
      type: 'TEXT' | 'IMAGE' | 'FILE';
      fileUrl?: string;
    }) => {
      try {
        const { roomId, content, type, fileUrl } = payload;

        if (!roomId || (!content && !fileUrl)) {
          return socket.emit('error_message', 'Invalid message payload.');
        }

        // Verify sender is in the room
        const roomMember = await prisma.roomMember.findUnique({
          where: { roomId_userId: { roomId, userId } },
        });

        if (!roomMember) {
          return socket.emit('error_message', 'Forbidden: You are not in this chat room.');
        }

        // Fetch all other room members
        const otherMembers = await prisma.roomMember.findMany({
          where: {
            roomId,
            userId: { not: userId },
          },
        });

        // Determine delivery status for each recipient in real-time
        const statusData = await Promise.all(
          otherMembers.map(async (member) => {
            const activeSockets = await presenceManager.getUserSockets(member.userId);
            // If the user has any open sockets, they are online and receive it immediately
            const initialStatus = activeSockets.length > 0 ? 'DELIVERED' : 'SENT';
            return {
              userId: member.userId,
              status: initialStatus,
            };
          })
        );

        // 1. Create message in DB
        const savedMessage = await prisma.message.create({
          data: {
            roomId,
            senderId: userId,
            content,
            type,
            fileUrl,
            statuses: {
              create: statusData.map((s) => ({
                userId: s.userId,
                status: s.status,
              })),
            },
          },
          include: {
            sender: {
              select: {
                id: true,
                username: true,
                avatarUrl: true,
              },
            },
            statuses: {
              select: {
                userId: true,
                status: true,
                updatedAt: true,
              },
            },
          },
        });

        // 2. Broadcast the message to all members' personal rooms for guaranteed instant delivery
        const roomMembers = await prisma.roomMember.findMany({
          where: { roomId },
          select: { userId: true },
        });

        for (const member of roomMembers) {
          io.to(member.userId).emit('new_message', savedMessage);
        }

        // Keep the room broadcast as a backup
        io.to(roomId).emit('new_message', savedMessage);
      } catch (err) {
        console.error('Error sending message:', err);
        socket.emit('error_message', 'Failed to deliver message.');
      }
    }
  );

  // -------------------------------------------------------------
  // EVENT: TYPING STATE UPDATES
  // -------------------------------------------------------------
  socket.on(
    'typing',
    async (payload: { roomId: string; isTyping: boolean }) => {
      const { roomId, isTyping } = payload;
      if (!roomId) return;

      // Broadcast typing state to the room, excluding the sender (backup)
      socket.to(roomId).emit('user_typing', {
        roomId,
        userId,
        username,
        isTyping,
      });

      // Broadcast typing state directly to other room members' personal rooms (primary)
      try {
        const otherMembers = await prisma.roomMember.findMany({
          where: {
            roomId,
            userId: { not: userId },
          },
          select: { userId: true },
        });

        for (const member of otherMembers) {
          io.to(member.userId).emit('user_typing', {
            roomId,
            userId,
            username,
            isTyping,
          });
        }
      } catch (err) {
        console.error('Error broadcasting typing indicator:', err);
      }
    }
  );

  // -------------------------------------------------------------
  // EVENT: MESSAGE STATUS CHANGE (DELIVERED / READ TICK)
  // -------------------------------------------------------------
  socket.on(
    'message_status',
    async (payload: {
      messageId: string;
      roomId: string;
      status: 'DELIVERED' | 'READ';
    }) => {
      try {
        const { messageId, roomId, status } = payload;

        if (!messageId || !roomId || !status) return;

        // Upsert the message status in the database
        const updatedStatus = await prisma.messageStatus.upsert({
          where: {
            messageId_userId: {
              messageId,
              userId,
            },
          },
          update: { status },
          create: {
            messageId,
            userId,
            status,
          },
        });

        const statusPayload = {
          messageId,
          roomId,
          userId,
          status: updatedStatus.status,
          updatedAt: updatedStatus.updatedAt,
        };

        // Broadcast the status update to everyone in the room (backup)
        io.to(roomId).emit('status_update', statusPayload);

        // Broadcast the status update to all room members' personal rooms (primary)
        const roomMembers = await prisma.roomMember.findMany({
          where: { roomId },
          select: { userId: true },
        });

        for (const member of roomMembers) {
          io.to(member.userId).emit('status_update', statusPayload);
        }
      } catch (err) {
        console.error('Error updating message status:', err);
      }
    }
  );

  // -------------------------------------------------------------
  // EVENT: DYNAMIC ROOM JOIN SUPPORT
  // -------------------------------------------------------------
  socket.on('join_room', (payload: { roomId: string }) => {
    const { roomId } = payload;
    if (roomId) {
      console.log(`🔌 Dynamic room join request: User ${username} joining room ${roomId}`);
      socket.join(roomId);
    }
  });
}
