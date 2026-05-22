import React, { createContext, useContext, useEffect, useState, useRef } from 'react';
import { io, Socket } from 'socket.io-client';
import { useAuth } from './AuthContext';

export interface MessageType {
  id: string;
  roomId: string;
  senderId: string;
  sender: {
    id: string;
    username: string;
    avatarUrl?: string;
  };
  content: string;
  type: 'TEXT' | 'IMAGE' | 'FILE';
  fileUrl?: string;
  createdAt: string;
  statuses: Array<{
    userId: string;
    status: 'SENT' | 'DELIVERED' | 'READ';
    updatedAt: string;
  }>;
}

export interface ChatRoomType {
  id: string;
  name: string;
  avatarUrl: string | null;
  isGroup: boolean;
  latestMessage: {
    id: string;
    content: string;
    type: 'TEXT' | 'IMAGE' | 'FILE';
    fileUrl?: string;
    sender: {
      id: string;
      username: string;
    };
    createdAt: string;
  } | null;
  unreadCount: number;
  otherMemberPresence?: {
    status: 'online' | 'offline';
    lastSeen: string | null;
  } | null;
  members: Array<{
    id: string;
    username: string;
    avatarUrl?: string;
  }>;
  createdAt: string;
}

interface SocketContextType {
  socket: Socket | null;
  isConnected: boolean;
  rooms: ChatRoomType[];
  messages: MessageType[];
  activeRoomId: string | null;
  typingUsers: { [userId: string]: { username: string; isTyping: boolean } };
  onlineUsers: { [userId: string]: { status: 'online' | 'offline'; lastSeen: string | null } };
  setActiveRoomId: (roomId: string | null) => void;
  sendMessage: (content: string, type?: 'TEXT' | 'IMAGE' | 'FILE', fileUrl?: string) => void;
  sendTypingStatus: (isTyping: boolean) => void;
  refreshChats: () => Promise<void>;
  loadMessages: (roomId: string) => Promise<void>;
  createChatRoom: (params: {
    isGroup: boolean;
    recipientId?: string;
    groupName?: string;
    memberIds?: string[];
  }) => Promise<ChatRoomType | null>;
}

const SocketContext = createContext<SocketContextType | undefined>(undefined);

export const SocketProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, token, backendUrl } = useAuth();
  const [socket, setSocket] = useState<Socket | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  
  // App States
  const [rooms, setRooms] = useState<ChatRoomType[]>([]);
  const [messages, setMessages] = useState<MessageType[]>([]);
  const [activeRoomId, setActiveRoomIdState] = useState<string | null>(null);
  const [typingUsers, setTypingUsers] = useState<{ [userId: string]: { username: string; isTyping: boolean } }>({});
  const [onlineUsers, setOnlineUsers] = useState<{ [userId: string]: { status: 'online' | 'offline'; lastSeen: string | null } }>({});

  const activeRoomIdRef = useRef<string | null>(null);

  const setActiveRoomId = (roomId: string | null) => {
    activeRoomIdRef.current = roomId;
    setActiveRoomIdState(roomId);
    
    // Clear typing states when changing rooms
    setTypingUsers({});

    // When entering a room, mark all unread messages from other senders in this room as READ
    if (roomId) {
      markAllUnreadAsRead(roomId);
      
      // Dynamic room join over Socket
      if (socket) {
        socket.emit('join_room', { roomId });
      }
    }
  };

  // -------------------------------------------------------------
  // REST API OPERATIONS
  // -------------------------------------------------------------
  const refreshChats = async () => {
    if (!token) return;
    try {
      const response = await fetch(`${backendUrl}/api/chats`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json();
      if (response.ok) {
        setRooms(data);
        
        // Populate initial presence for 1-on-1 chats into onlineUsers state
        const presenceMap: any = { ...onlineUsers };
        data.forEach((room: ChatRoomType) => {
          if (!room.isGroup && room.otherMemberPresence && room.members) {
            const recipient = room.members.find((m) => m.id !== user?.id);
            if (recipient) {
              presenceMap[recipient.id] = {
                status: room.otherMemberPresence.status,
                lastSeen: room.otherMemberPresence.lastSeen,
              };
            }
          }
        });
        setOnlineUsers(presenceMap);
      }
    } catch (err) {
      console.warn('Error fetching active chats:', err);
    }
  };

  const loadMessages = async (roomId: string) => {
    if (!token) return;
    try {
      const response = await fetch(`${backendUrl}/api/chats/${roomId}/messages?limit=50`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json();
      if (response.ok) {
        // Prisma returns message list sorted by desc (most recent first). 
        // We reverse it to display chronologically in the scroll view.
        setMessages(data.messages.reverse());
      }
    } catch (err) {
      console.warn('Error loading messages history:', err);
    }
  };

  const createChatRoom = async (params: {
    isGroup: boolean;
    recipientId?: string;
    groupName?: string;
    memberIds?: string[];
  }): Promise<ChatRoomType | null> => {
    if (!token) return null;
    try {
      const response = await fetch(`${backendUrl}/api/chats`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(params),
      });
      const data = await response.json();
      if (response.ok) {
        await refreshChats();
        return data;
      }
      return null;
    } catch (err) {
      console.error('Error creating chat room:', err);
      return null;
    }
  };

  // Mark all unread messages as read
  const markAllUnreadAsRead = (roomId: string) => {
    if (!socket || !user) return;
    
    // Find messages in active room sent by others where current user has not marked as READ
    messages.forEach((msg) => {
      if (msg.roomId === roomId && msg.senderId !== user.id) {
        const myStatus = msg.statuses.find((s) => s.userId === user.id);
        if (!myStatus || myStatus.status !== 'READ') {
          socket.emit('message_status', {
            messageId: msg.id,
            roomId,
            status: 'READ',
          });
        }
      }
    });

    // Reset local unread room badge
    setRooms((prev) =>
      prev.map((r) => (r.id === roomId ? { ...r, unreadCount: 0 } : r))
    );
  };

  // -------------------------------------------------------------
  // SOCKET.IO OPERATIONS
  // -------------------------------------------------------------
  useEffect(() => {
    if (!token || !user) {
      if (socket) {
        socket.disconnect();
        setSocket(null);
      }
      setIsConnected(false);
      return;
    }

    // Connect to WebSocket Gateway
    const socketInstance = io(backendUrl, {
      auth: { token },
      transports: ['polling', 'websocket'], // Allow polling fallback for Vercel serverless
    });

    socketInstance.on('connect', () => {
      console.log('⚡ Socket connected to server');
      setIsConnected(true);
      refreshChats();

      // Automatically join currently active chat room upon connection/reconnection
      const currentActiveRoom = activeRoomIdRef.current;
      if (currentActiveRoom) {
        socketInstance.emit('join_room', { roomId: currentActiveRoom });
      }
    });

    socketInstance.on('disconnect', () => {
      console.log('🔌 Socket disconnected from server');
      setIsConnected(false);
    });

    // 1. Listening for dynamic ONLINE presence changes
    socketInstance.on('user_presence_change', (data: { userId: string; username: string; status: 'online' | 'offline'; lastSeen: string | null }) => {
      setOnlineUsers((prev) => ({
        ...prev,
        [data.userId]: {
          status: data.status,
          lastSeen: data.lastSeen,
        },
      }));

      // Update room presence states instantly in chat dashboard
      setRooms((prevRooms) =>
        prevRooms.map((room) => {
          if (!room.isGroup && room.members.some((m) => m.id === data.userId)) {
            return {
              ...room,
              otherMemberPresence: {
                status: data.status,
                lastSeen: data.lastSeen,
              },
            };
          }
          return room;
        })
      );
    });

    // 2. Listening for incoming new messages
    socketInstance.on('new_message', (message: MessageType) => {
      const activeRoomIdStr = activeRoomIdRef.current;

      // Case A: User is currently inside this chat room
      if (activeRoomIdStr === message.roomId) {
        setMessages((prev) => {
          if (prev.some((m) => m.id === message.id)) return prev;
          return [...prev, message];
        });
        
        // If message is sent by another user, mark as READ instantly
        if (message.senderId !== user.id) {
          socketInstance.emit('message_status', {
            messageId: message.id,
            roomId: message.roomId,
            status: 'READ',
          });
        }
      } 
      // Case B: User has this chat room closed
      else {
        // If message is sent by another user, emit DELIVERED instantly
        if (message.senderId !== user.id) {
          socketInstance.emit('message_status', {
            messageId: message.id,
            roomId: message.roomId,
            status: 'DELIVERED',
          });
        }
      }

      // Re-trigger rooms REST pull to update badges and message snippet
      refreshChats();
    });

    // 3. Listening for message status updates (double ticks gray/blue)
    socketInstance.on('status_update', (data: { messageId: string; roomId: string; userId: string; status: 'DELIVERED' | 'READ'; updatedAt: string }) => {
      // Update ticks inside the open message feed
      setMessages((prevMessages) =>
        prevMessages.map((msg) => {
          if (msg.id === data.messageId) {
            const existingIndex = msg.statuses.findIndex((s) => s.userId === data.userId);
            let updatedStatuses = [...msg.statuses];

            if (existingIndex > -1) {
              updatedStatuses[existingIndex] = {
                userId: data.userId,
                status: data.status,
                updatedAt: data.updatedAt,
              };
            } else {
              updatedStatuses.push({
                userId: data.userId,
                status: data.status,
                updatedAt: data.updatedAt,
              });
            }

            return {
              ...msg,
              statuses: updatedStatuses,
            };
          }
          return msg;
        })
      );
    });

    // 4. Listening for typing indicators
    socketInstance.on('user_typing', (data: { roomId: string; userId: string; username: string; isTyping: boolean }) => {
      const activeRoomIdStr = activeRoomIdRef.current;
      if (activeRoomIdStr === data.roomId) {
        // Safeguard: Never show self-typing indicator on your own screen
        if (data.userId === user?.id) return;

        setTypingUsers((prev) => {
          const updated = { ...prev };
          if (data.isTyping) {
            updated[data.userId] = { username: data.username, isTyping: true };
          } else {
            delete updated[data.userId];
          }
          return updated;
        });
      }
    });

    setSocket(socketInstance);

    return () => {
      socketInstance.disconnect();
    };
  }, [token, user]);

  // -------------------------------------------------------------
  // EMISSION WRAPPER ACTIONS
  // -------------------------------------------------------------
  const sendMessage = (content: string, type: 'TEXT' | 'IMAGE' | 'FILE' = 'TEXT', fileUrl?: string) => {
    if (!socket || !activeRoomId) return;
    socket.emit('send_message', {
      roomId: activeRoomId,
      content,
      type,
      fileUrl,
    });
  };

  const sendTypingStatus = (isTyping: boolean) => {
    if (!socket || !activeRoomId) return;
    socket.emit('typing', {
      roomId: activeRoomId,
      isTyping,
    });
  };

  return (
    <SocketContext.Provider
      value={{
        socket,
        isConnected,
        rooms,
        messages,
        activeRoomId,
        typingUsers,
        onlineUsers,
        setActiveRoomId,
        sendMessage,
        sendTypingStatus,
        refreshChats,
        loadMessages,
        createChatRoom,
      }}
    >
      {children}
    </SocketContext.Provider>
  );
};

export const useSocket = () => {
  const context = useContext(SocketContext);
  if (!context) {
    throw new Error('useSocket must be wrapped within SocketProvider');
  }
  return context;
};
