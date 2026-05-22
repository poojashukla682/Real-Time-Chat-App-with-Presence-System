import React, { useEffect, useRef } from 'react';
import {
  StyleSheet,
  View,
  Text,
  FlatList,
  TouchableOpacity,
  Image,
  SafeAreaView,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useSocket } from '../context/SocketContext';
import { useAuth } from '../context/AuthContext';
import { COLORS } from '../theme/colors';
import { MessageBubble } from '../components/MessageBubble';
import { CustomInput } from '../components/CustomInput';
import { BouncingDots } from '../components/BouncingDots';
import { PulseIndicator } from '../components/PulseIndicator';

interface ChatRoomScreenProps {
  roomId: string;
  onBack: () => void;
}

export const ChatRoomScreen: React.FC<ChatRoomScreenProps> = ({
  roomId,
  onBack,
}) => {
  const { user } = useAuth();
  const {
    messages,
    setActiveRoomId,
    loadMessages,
    rooms,
    sendMessage,
    sendTypingStatus,
    typingUsers,
    onlineUsers,
  } = useSocket();

  const flatListRef = useRef<FlatList>(null);

  // Initialize room states
  useEffect(() => {
    setActiveRoomId(roomId);
    loadMessages(roomId);

    return () => {
      setActiveRoomId(null);
    };
  }, [roomId]);

  // Find active room metadata
  const currentRoom = rooms.find((r) => r.id === roomId);

  // Resolve headers details (name/avatar/presence)
  let roomName = currentRoom?.name || 'Chat';
  let roomAvatar = currentRoom?.avatarUrl || null;
  let isOnline = false;
  let lastSeenStr: string | null = null;
  let isGroup = currentRoom?.isGroup || false;

  if (!isGroup && currentRoom) {
    const recipient = currentRoom.members.find((m) => m.id !== user?.id);
    if (recipient) {
      roomName = recipient.username;
      roomAvatar = recipient.avatarUrl || null;

      // Monitor presence globally
      const presence = onlineUsers[recipient.id];
      if (presence) {
        isOnline = presence.status === 'online';
        lastSeenStr = presence.lastSeen;
      }
    }
  }

  // Format last seen (e.g. "Last seen 5m ago")
  const formatLastSeen = (dateStr: string | null) => {
    if (!dateStr) return 'Offline';
    try {
      const date = new Date(dateStr);
      const now = new Date();
      const diffMs = now.getTime() - date.getTime();
      const diffMins = Math.floor(diffMs / (1000 * 60));

      if (diffMins < 1) return 'Last seen just now';
      if (diffMins < 60) return `Last seen ${diffMins}m ago`;
      
      const diffHours = Math.floor(diffMins / 60);
      if (diffHours < 24) return `Last seen ${diffHours}h ago`;

      return `Last seen on ${date.toLocaleDateString()}`;
    } catch (e) {
      return 'Offline';
    }
  };

  // Determine typing states
  const typingUserIds = Object.keys(typingUsers).filter((uId) => uId !== user?.id);
  const typingUser = typingUserIds.length > 0 ? typingUsers[typingUserIds[0]] : null;

  // Process message outputs (sorted by chronological asc in context, 
  // we reverse back to desc for the inverted flatlist)
  const displayMessages = [...messages].reverse();

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView
        style={styles.keyboardContainer}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}
      >
        {/* Room Header Panel */}
        <View style={styles.header}>
          <TouchableOpacity style={styles.backButton} onPress={onBack} activeOpacity={0.7}>
            <Text style={styles.backIcon}>←</Text>
          </TouchableOpacity>

          <Image
            source={{
              uri: roomAvatar || `https://api.dicebear.com/7.x/identicon/svg?seed=${roomId}`,
            }}
            style={styles.avatar}
          />

          <View style={styles.headerInfo}>
            <Text style={styles.roomName} numberOfLines={1}>
              {roomName}
            </Text>
            {isGroup ? (
              <Text style={styles.statusText} numberOfLines={1}>
                Group · {currentRoom?.members.length || 0} members
              </Text>
            ) : (
              <View style={styles.presenceRow}>
                {isOnline && (
                  <View style={styles.headerPulse}>
                    <PulseIndicator size={6} active={true} />
                  </View>
                )}
                <Text style={[styles.statusText, isOnline && styles.onlineText]}>
                  {isOnline ? 'Online' : formatLastSeen(lastSeenStr)}
                </Text>
              </View>
            )}
          </View>
        </View>

        {/* Message Logs Viewport */}
        <View style={styles.chatFeed}>
          <FlatList
            ref={flatListRef}
            data={displayMessages}
            keyExtractor={(item) => item.id}
            renderItem={({ item }) => (
              <MessageBubble
                message={item}
                currentUserId={user?.id || ''}
                isGroup={isGroup}
              />
            )}
            inverted // Messages slide up, newest at bottom
            contentContainerStyle={styles.listContent}
          />

          {/* Glowing Float Typing Indicator */}
          {typingUser && (
            <View style={styles.typingContainer}>
              <View style={styles.typingBubble}>
                <BouncingDots />
                <Text style={styles.typingText}>
                  {typingUser.username} is typing...
                </Text>
              </View>
            </View>
          )}
        </View>

        {/* Custom Text/File Input Bar */}
        <CustomInput
          onSendMessage={sendMessage}
          onSendTyping={sendTypingStatus}
        />
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
    paddingTop: Platform.OS === 'android' ? 30 : 0,
  },
  keyboardContainer: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
  },
  backButton: {
    width: 32,
    height: 32,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 8,
  },
  backIcon: {
    fontSize: 22,
    color: COLORS.primaryLight,
    fontWeight: 'bold',
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginRight: 12,
  },
  headerInfo: {
    flex: 1,
  },
  roomName: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  presenceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 2,
  },
  headerPulse: {
    marginRight: 6,
  },
  statusText: {
    fontSize: 11,
    color: COLORS.textSecondary,
  },
  onlineText: {
    color: COLORS.online,
    fontWeight: '600',
  },
  chatFeed: {
    flex: 1,
    position: 'relative',
    backgroundColor: COLORS.background,
  },
  listContent: {
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  typingContainer: {
    position: 'absolute',
    bottom: 8,
    left: 16,
    zIndex: 999,
  },
  typingBubble: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 16,
    paddingVertical: 6,
    paddingHorizontal: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  typingText: {
    color: COLORS.textSecondary,
    fontSize: 12,
    marginLeft: 6,
    fontWeight: '500',
  },
});
