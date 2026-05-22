import React, { useState, useEffect } from 'react';
import {
  StyleSheet,
  View,
  Text,
  FlatList,
  TouchableOpacity,
  Image,
  TextInput,
  ActivityIndicator,
  SafeAreaView,
  Platform,
} from 'react-native';
import { useSocket, ChatRoomType } from '../context/SocketContext';
import { useAuth } from '../context/AuthContext';
import { COLORS } from '../theme/colors';
import { PulseIndicator } from '../components/PulseIndicator';

interface ChatListScreenProps {
  onSelectRoom: (roomId: string) => void;
  onNavigateToGroup: () => void;
}

export const ChatListScreen: React.FC<ChatListScreenProps> = ({
  onSelectRoom,
  onNavigateToGroup,
}) => {
  const { user, logout, token, backendUrl } = useAuth();
  const { rooms, refreshChats, createChatRoom, onlineUsers, typingUsers } = useSocket();

  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);

  useEffect(() => {
    refreshChats();
  }, []);

  // -------------------------------------------------------------
  // USER SEARCH HANDLER (Real-Time API Fetch)
  // -------------------------------------------------------------
  useEffect(() => {
    if (searchQuery.trim() === '') {
      setSearchResults([]);
      return;
    }

    const delayDebounce = setTimeout(async () => {
      setIsSearching(true);
      try {
        const response = await fetch(`${backendUrl}/api/users/search?query=${encodeURIComponent(searchQuery)}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await response.json();
        if (response.ok) {
          setSearchResults(data);
        }
      } catch (err) {
        console.warn('Search query failed:', err);
      } finally {
        setIsSearching(false);
      }
    }, 400); // 400ms debounce on keystrokes

    return () => clearTimeout(delayDebounce);
  }, [searchQuery]);

  const handleStartChat = async (recipientId: string) => {
    setSearchQuery('');
    setSearchResults([]);
    const room = await createChatRoom({ isGroup: false, recipientId });
    if (room) {
      onSelectRoom(room.id);
    }
  };

  const handleRefresh = async () => {
    setIsRefreshing(true);
    await refreshChats();
    setIsRefreshing(false);
  };

  // Helper to format timestamps for row list (e.g. Yesterday, 12:43 PM, 23 May)
  const formatListDate = (dateStr: string | undefined) => {
    if (!dateStr) return '';
    try {
      const date = new Date(dateStr);
      const now = new Date();
      
      const diffMs = now.getTime() - date.getTime();
      const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

      if (diffDays === 0) {
        return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      } else if (diffDays === 1) {
        return 'Yesterday';
      } else if (diffDays < 7) {
        return date.toLocaleDateString([], { weekday: 'short' });
      } else {
        return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
      }
    } catch (e) {
      return '';
    }
  };

  // Helper to resolve if someone is currently typing in a specific room
  const getRoomTypingStatus = (room: ChatRoomType) => {
    // For 1-on-1s, check if the other user is typing
    if (!room.isGroup) {
      const otherMember = room.members.find((m) => m.id !== user?.id);
      if (otherMember && typingUsers[otherMember.id]) {
        return `${otherMember.username} is typing...`;
      }
    } else {
      // For groups, find any active typing user excluding ourselves
      const typingMembers = Object.keys(typingUsers).filter(
        (tUserId) => tUserId !== user?.id && room.members.some((m) => m.id === tUserId)
      );
      if (typingMembers.length > 0) {
        const typingUser = typingUsers[typingMembers[0]];
        return `${typingUser.username} is typing...`;
      }
    }
    return null;
  };

  const renderRoomItem = ({ item }: { item: ChatRoomType }) => {
    const typingText = getRoomTypingStatus(item);

    // Resolve online presence state for 1-on-1 recipient
    let isOnline = false;
    if (!item.isGroup && item.members) {
      const recipient = item.members.find((m) => m.id !== user?.id);
      if (recipient && onlineUsers[recipient.id]) {
        isOnline = onlineUsers[recipient.id].status === 'online';
      }
    }

    return (
      <TouchableOpacity
        style={styles.roomRow}
        activeOpacity={0.7}
        onPress={() => onSelectRoom(item.id)}
      >
        {/* Avatar image with pulsing active indicator */}
        <View style={styles.avatarWrapper}>
          <Image
            source={{
              uri: item.avatarUrl || `https://api.dicebear.com/7.x/identicon/svg?seed=${item.id}`,
            }}
            style={styles.avatar}
          />
          {!item.isGroup && (
            <View style={styles.presenceBadge}>
              <PulseIndicator size={8} active={isOnline} />
            </View>
          )}
        </View>

        {/* Content body */}
        <View style={styles.rowContent}>
          <View style={styles.rowHeader}>
            <Text style={styles.roomName} numberOfLines={1}>
              {item.name}
            </Text>
            <Text style={styles.dateText}>
              {formatListDate(item.latestMessage?.createdAt || item.createdAt)}
            </Text>
          </View>

          <View style={styles.rowFooter}>
            {typingText ? (
              <Text style={styles.typingIndicatorText} numberOfLines={1}>
                {typingText}
              </Text>
            ) : item.latestMessage ? (
              <Text style={styles.messageSnippet} numberOfLines={1}>
                {item.isGroup && `${item.latestMessage.sender.username}: `}
                {item.latestMessage.type === 'IMAGE' ? '📷 Photo' : item.latestMessage.type === 'FILE' ? '📄 Attachment' : item.latestMessage.content}
              </Text>
            ) : (
              <Text style={styles.noMessageText}>No messages yet</Text>
            )}

            {item.unreadCount > 0 && (
              <View style={styles.unreadBadge}>
                <Text style={styles.unreadCountText}>{item.unreadCount}</Text>
              </View>
            )}
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      {/* Header Panel */}
      <View style={styles.header}>
        <View style={styles.profileRow}>
          <Image source={{ uri: user?.avatarUrl }} style={styles.myAvatar} />
          <View>
            <Text style={styles.welcomeText}>Logged in as</Text>
            <Text style={styles.myUsername}>{user?.username}</Text>
          </View>
        </View>

        <View style={styles.headerButtons}>
          <TouchableOpacity
            style={styles.iconButton}
            onPress={onNavigateToGroup}
            activeOpacity={0.7}
          >
            <Text style={styles.btnIcon}>👥</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.iconButton, styles.logoutButton]}
            onPress={logout}
            activeOpacity={0.7}
          >
            <Text style={styles.btnIcon}>🚪</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* User Search Bar */}
      <View style={styles.searchBarBox}>
        <TextInput
          style={styles.searchInput}
          placeholder="🔍 Search users to chat..."
          placeholderTextColor={COLORS.textMuted}
          value={searchQuery}
          onChangeText={setSearchQuery}
          autoCapitalize="none"
          autoCorrect={false}
        />
        {searchQuery !== '' && (
          <TouchableOpacity onPress={() => setSearchQuery('')}>
            <Text style={styles.clearText}>Clear</Text>
          </TouchableOpacity>
        )}
      </View>

      {/* Search Overlay Results list */}
      {searchQuery !== '' && (
        <View style={styles.searchDropdown}>
          {isSearching ? (
            <ActivityIndicator size="small" color={COLORS.primary} style={{ margin: 16 }} />
          ) : searchResults.length > 0 ? (
            <FlatList
              data={searchResults}
              keyExtractor={(item) => item.id}
              renderItem={({ item }) => {
                const searchUserOnline = onlineUsers[item.id]?.status === 'online';
                return (
                  <TouchableOpacity
                    style={styles.searchItem}
                    onPress={() => handleStartChat(item.id)}
                    activeOpacity={0.7}
                  >
                    <View style={styles.avatarWrapper}>
                      <Image source={{ uri: item.avatarUrl }} style={styles.searchAvatar} />
                      <View style={styles.presenceBadge}>
                        <PulseIndicator size={6} active={searchUserOnline} />
                      </View>
                    </View>
                    <Text style={styles.searchUsername}>{item.username}</Text>
                  </TouchableOpacity>
                );
              }}
            />
          ) : (
            <Text style={styles.noResultsText}>No users found matching "{searchQuery}"</Text>
          )}
        </View>
      )}

      {/* Active Chats List */}
      <View style={styles.listContainer}>
        <FlatList
          data={rooms}
          keyExtractor={(item) => item.id}
          renderItem={renderRoomItem}
          onRefresh={handleRefresh}
          refreshing={isRefreshing}
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Text style={styles.emptyIcon}>💬</Text>
              <Text style={styles.emptyTitle}>No active chats yet</Text>
              <Text style={styles.emptySubtitle}>
                Type a name in the search bar above to start a 1-on-1 chat or create a group room!
              </Text>
            </View>
          }
        />
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
    paddingTop: Platform.OS === 'android' ? 30 : 0,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
  },
  profileRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  myAvatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    marginRight: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  welcomeText: {
    fontSize: 11,
    color: COLORS.textSecondary,
  },
  myUsername: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  headerButtons: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  iconButton: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: COLORS.background,
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  logoutButton: {
    borderColor: '#451A1A',
  },
  btnIcon: {
    fontSize: 16,
  },
  searchBarBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    borderRadius: 12,
    marginHorizontal: 20,
    marginVertical: 12,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  searchInput: {
    flex: 1,
    height: 40,
    color: COLORS.textPrimary,
    fontSize: 14,
  },
  clearText: {
    color: COLORS.primaryLight,
    fontSize: 12,
    fontWeight: '600',
  },
  searchDropdown: {
    backgroundColor: COLORS.surface,
    marginHorizontal: 20,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    maxHeight: 200,
    zIndex: 999,
    position: 'absolute',
    top: 126,
    left: 0,
    right: 0,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.3,
    shadowRadius: 15,
    elevation: 10,
  },
  searchItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderBottomWidth: 1,
    borderColor: COLORS.background,
  },
  searchAvatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
    marginRight: 10,
  },
  searchUsername: {
    color: COLORS.textPrimary,
    fontWeight: '600',
    fontSize: 14,
  },
  noResultsText: {
    color: COLORS.textSecondary,
    fontSize: 13,
    padding: 16,
    textAlign: 'center',
  },
  listContainer: {
    flex: 1,
  },
  roomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderColor: COLORS.border,
  },
  avatarWrapper: {
    position: 'relative',
    marginRight: 16,
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  presenceBadge: {
    position: 'absolute',
    bottom: -2,
    right: -2,
    borderWidth: 2,
    borderColor: COLORS.background,
    borderRadius: 99,
  },
  rowContent: {
    flex: 1,
  },
  rowHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  roomName: {
    fontSize: 16,
    fontWeight: '600',
    color: COLORS.textPrimary,
    flex: 1,
    marginRight: 10,
  },
  dateText: {
    fontSize: 11,
    color: COLORS.textMuted,
  },
  rowFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  messageSnippet: {
    fontSize: 13,
    color: COLORS.textSecondary,
    flex: 1,
    marginRight: 10,
  },
  typingIndicatorText: {
    fontSize: 13,
    color: COLORS.primaryLight,
    fontWeight: '500',
    flex: 1,
    marginRight: 10,
  },
  noMessageText: {
    fontSize: 13,
    color: COLORS.textMuted,
    fontStyle: 'italic',
  },
  unreadBadge: {
    backgroundColor: COLORS.unreadBadge,
    borderRadius: 10,
    paddingHorizontal: 7,
    paddingVertical: 2,
    minWidth: 18,
    justifyContent: 'center',
    alignItems: 'center',
  },
  unreadCountText: {
    color: '#FFF',
    fontSize: 10,
    fontWeight: 'bold',
  },
  emptyBox: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 40,
    marginTop: 60,
  },
  emptyIcon: {
    fontSize: 48,
    marginBottom: 16,
    opacity: 0.5,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginBottom: 8,
  },
  emptySubtitle: {
    fontSize: 13,
    color: COLORS.textSecondary,
    textAlign: 'center',
    lineHeight: 18,
  },
});
