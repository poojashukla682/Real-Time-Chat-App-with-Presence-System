import { Response } from 'express';
import { prisma } from '../config/db';
import { AuthenticatedRequest } from '../middleware/auth';
import { presenceManager } from '../services/presenceService';

// -------------------------------------------------------------
// SEARCH USERS TO START A CHAT
// -------------------------------------------------------------
export async function searchUsers(req: AuthenticatedRequest, res: Response) {
  try {
    const currentUserId = req.user?.id;
    const { query } = req.query;

    if (!currentUserId) return res.status(401).json({ error: 'Unauthorized' });

    const searchStr = typeof query === 'string' ? query.trim() : '';

    const users = await prisma.user.findMany({
      where: {
        id: { not: currentUserId },
        username: {
          contains: searchStr.toLowerCase(),
        },
      },
      select: {
        id: true,
        username: true,
        avatarUrl: true,
      },
      take: 20,
    });

    // Decorate search results with presence
    const decoratedUsers = await Promise.all(
      users.map(async (user) => {
        const presence = await presenceManager.getUserPresence(user.id);
        return {
          ...user,
          presence: {
            status: presence.status,
            lastSeen: presence.lastSeen,
          },
        };
      })
    );

    return res.status(200).json(decoratedUsers);
  } catch (error) {
    console.error('Search users error:', error);
    return res.status(500).json({ error: 'Failed to search users.' });
  }
}

// -------------------------------------------------------------
// GET USER CHAT ROOMS LIST
// -------------------------------------------------------------
export async function getUserChats(req: AuthenticatedRequest, res: Response) {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });

    // Find all rooms this user is in
    const roomMemberships = await prisma.roomMember.findMany({
      where: { userId },
      select: { roomId: true },
    });

    const roomIds = roomMemberships.map((m) => m.roomId);

    if (roomIds.length === 0) {
      return res.status(200).json([]);
    }

    // Fetch rooms with messages and members
    const rooms = await prisma.room.findMany({
      where: { id: { in: roomIds } },
      include: {
        members: {
          include: {
            user: {
              select: {
                id: true,
                username: true,
                avatarUrl: true,
              },
            },
          },
        },
        messages: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          include: {
            sender: {
              select: {
                id: true,
                username: true,
              },
            },
          },
        },
      },
    });

    // Decorate rooms with unread counts and presence details for 1-on-1s
    const chatList = await Promise.all(
      rooms.map(async (room) => {
        const latestMessage = room.messages[0] || null;

        // Calculate unread count (messages in this room sent by others that don't have a READ status for this user)
        const unreadCount = await prisma.message.count({
          where: {
            roomId: room.id,
            senderId: { not: userId },
            NOT: {
              statuses: {
                some: {
                  userId,
                  status: 'READ',
                },
              },
            },
          },
        });

        // Determine room details (name/avatar) based on whether it is a group
        let roomName = room.name || 'Chat';
        let roomAvatar = null;
        let otherMemberPresence = null;
        
        const otherMembers = room.members
          .filter((m) => m.userId !== userId)
          .map((m) => m.user);

        if (!room.isGroup) {
          const recipient = otherMembers[0];
          if (recipient) {
            roomName = recipient.username;
            roomAvatar = recipient.avatarUrl;

            // Fetch presence for 1-on-1 recipient
            const presence = await presenceManager.getUserPresence(recipient.id);
            otherMemberPresence = {
              status: presence.status,
              lastSeen: presence.lastSeen,
            };
          }
        } else {
          roomAvatar = `https://api.dicebear.com/7.x/identicon/svg?seed=${encodeURIComponent(room.id)}`;
        }

        return {
          id: room.id,
          name: roomName,
          avatarUrl: roomAvatar,
          isGroup: room.isGroup,
          latestMessage: latestMessage
            ? {
                id: latestMessage.id,
                content: latestMessage.content,
                type: latestMessage.type,
                fileUrl: latestMessage.fileUrl,
                sender: latestMessage.sender,
                createdAt: latestMessage.createdAt,
              }
            : null,
          unreadCount,
          otherMemberPresence,
          members: room.members.map((m) => ({
            id: m.user.id,
            username: m.user.username,
            avatarUrl: m.user.avatarUrl,
          })),
          createdAt: room.createdAt,
        };
      })
    );

    // Sort by latest message date (most recent first)
    chatList.sort((a, b) => {
      const dateA = a.latestMessage ? new Date(a.latestMessage.createdAt).getTime() : new Date(a.createdAt).getTime();
      const dateB = b.latestMessage ? new Date(b.latestMessage.createdAt).getTime() : new Date(b.createdAt).getTime();
      return dateB - dateA;
    });

    return res.status(200).json(chatList);
  } catch (error) {
    console.error('Error fetching user chats:', error);
    return res.status(500).json({ error: 'Failed to fetch active chats.' });
  }
}

// -------------------------------------------------------------
// CREATE A NEW CHAT ROOM (1-on-1 or Group)
// -------------------------------------------------------------
export async function createChat(req: AuthenticatedRequest, res: Response) {
  try {
    const creatorId = req.user?.id;
    const { isGroup, recipientId, groupName, memberIds } = req.body;

    if (!creatorId) return res.status(401).json({ error: 'Unauthorized' });

    // Handle 1-on-1 Chat
    if (!isGroup) {
      if (!recipientId) {
        return res.status(400).json({ error: 'Recipient ID is required for 1-on-1 chat.' });
      }

      // Check if a 1-on-1 room already exists between creator and recipient
      const existingRooms = await prisma.room.findMany({
        where: { isGroup: false },
        include: { members: true },
      });

      const existingRoom = existingRooms.find((room) => {
        const memberIds = room.members.map((m) => m.userId);
        return memberIds.includes(creatorId) && memberIds.includes(recipientId);
      });

      if (existingRoom) {
        // Return existing room decorated for listing
        const recipient = await prisma.user.findUnique({
          where: { id: recipientId },
          select: { id: true, username: true, avatarUrl: true },
        });

        const presence = await presenceManager.getUserPresence(recipientId);

        return res.status(200).json({
          id: existingRoom.id,
          name: recipient?.username || 'Chat',
          avatarUrl: recipient?.avatarUrl || null,
          isGroup: false,
          latestMessage: null,
          unreadCount: 0,
          otherMemberPresence: {
            status: presence.status,
            lastSeen: presence.lastSeen,
          },
          members: [
            { id: creatorId, username: req.user?.username },
            { id: recipientId, username: recipient?.username, avatarUrl: recipient?.avatarUrl },
          ],
          createdAt: existingRoom.createdAt,
        });
      }

      // Create new 1-on-1 Room
      const newRoom = await prisma.room.create({
        data: {
          isGroup: false,
          members: {
            create: [
              { userId: creatorId },
              { userId: recipientId },
            ],
          },
        },
        include: {
          members: {
            include: {
              user: {
                select: { id: true, username: true, avatarUrl: true },
              },
            },
          },
        },
      });

      const recipientUser = newRoom.members.find((m) => m.userId === recipientId)?.user;
      const presence = await presenceManager.getUserPresence(recipientId);

      return res.status(201).json({
        id: newRoom.id,
        name: recipientUser?.username || 'Chat',
        avatarUrl: recipientUser?.avatarUrl || null,
        isGroup: false,
        latestMessage: null,
        unreadCount: 0,
        otherMemberPresence: {
          status: presence.status,
          lastSeen: presence.lastSeen,
        },
        members: newRoom.members.map((m) => m.user),
        createdAt: newRoom.createdAt,
      });
    }

    // Handle Group Chat
    if (isGroup) {
      if (!groupName || groupName.trim() === '') {
        return res.status(400).json({ error: 'Group name is required.' });
      }

      const allMemberIds = Array.isArray(memberIds) ? memberIds : [];
      if (!allMemberIds.includes(creatorId)) {
        allMemberIds.push(creatorId);
      }

      if (allMemberIds.length < 2) {
        return res.status(400).json({ error: 'A group must contain at least 2 members.' });
      }

      const newGroupRoom = await prisma.room.create({
        data: {
          name: groupName,
          isGroup: true,
          members: {
            create: allMemberIds.map((uId: string) => ({ userId: uId })),
          },
        },
        include: {
          members: {
            include: {
              user: {
                select: { id: true, username: true, avatarUrl: true },
              },
            },
          },
        },
      });

      return res.status(201).json({
        id: newGroupRoom.id,
        name: newGroupRoom.name,
        avatarUrl: `https://api.dicebear.com/7.x/identicon/svg?seed=${encodeURIComponent(newGroupRoom.id)}`,
        isGroup: true,
        latestMessage: null,
        unreadCount: 0,
        otherMemberPresence: null,
        members: newGroupRoom.members.map((m) => m.user),
        createdAt: newGroupRoom.createdAt,
      });
    }
  } catch (error) {
    console.error('Error creating chat room:', error);
    return res.status(500).json({ error: 'Failed to create chat room.' });
  }
}

// -------------------------------------------------------------
// GET PAGINATED ROOM MESSAGES (Infinite Scroll Support)
// -------------------------------------------------------------
export async function getChatMessages(req: AuthenticatedRequest, res: Response) {
  try {
    const userId = req.user?.id;
    const { roomId } = req.params;
    const { limit = '50', cursor } = req.query;

    if (!userId) return res.status(401).json({ error: 'Unauthorized' });

    // Verify user is member of the room
    const isMember = await prisma.roomMember.findUnique({
      where: {
        roomId_userId: { roomId, userId },
      },
    });

    if (!isMember) {
      return res.status(403).json({ error: 'You are not a member of this chat room.' });
    }

    const parsedLimit = parseInt(limit as string, 10);
    const queryArgs: any = {
      where: { roomId },
      take: parsedLimit,
      orderBy: { createdAt: 'desc' },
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
    };

    if (cursor && typeof cursor === 'string' && cursor !== '') {
      queryArgs.skip = 1; // Skip the cursor itself
      queryArgs.cursor = { id: cursor };
    }

    const messages = await prisma.message.findMany(queryArgs);

    // Format output
    const formattedMessages = messages.map((msg: any) => ({
      id: msg.id,
      roomId: msg.roomId,
      senderId: msg.senderId,
      sender: msg.sender,
      content: msg.content,
      type: msg.type,
      fileUrl: msg.fileUrl,
      createdAt: msg.createdAt,
      statuses: msg.statuses.map((s: any) => ({
        userId: s.userId,
        status: s.status,
        updatedAt: s.updatedAt,
      })),
    }));

    const nextCursor = messages.length === parsedLimit ? messages[messages.length - 1].id : null;

    return res.status(200).json({
      messages: formattedMessages,
      nextCursor,
    });
  } catch (error) {
    console.error('Error fetching room messages:', error);
    return res.status(500).json({ error: 'Failed to retrieve message logs.' });
  }
}

// -------------------------------------------------------------
// MEDIA UPLOAD RESOLVER
// -------------------------------------------------------------
export async function uploadMedia(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No media file provided.' });
    }

    // Determine path based on files served by static uploads
    const serverUrl = `${req.protocol}://${req.get('host')}`;
    const fileUrl = `${serverUrl}/uploads/${req.file.filename}`;
    
    // Auto-detect type
    let type = 'FILE';
    if (req.file.mimetype.startsWith('image/')) {
      type = 'IMAGE';
    }

    return res.status(200).json({
      url: fileUrl,
      type,
      filename: req.file.originalname,
      size: req.file.size,
    });
  } catch (error) {
    console.error('Media upload error:', error);
    return res.status(500).json({ error: 'Failed to process media attachment.' });
  }
}
