import React, { useState, useEffect } from 'react';
import {
  StyleSheet,
  View,
  Text,
  TextInput,
  FlatList,
  TouchableOpacity,
  Image,
  ActivityIndicator,
  SafeAreaView,
  Platform,
} from 'react-native';
import { useSocket } from '../context/SocketContext';
import { useAuth } from '../context/AuthContext';
import { COLORS } from '../theme/colors';

interface CreateGroupScreenProps {
  onBack: () => void;
  onCreateSuccess: (roomId: string) => void;
}

export const CreateGroupScreen: React.FC<CreateGroupScreenProps> = ({
  onBack,
  onCreateSuccess,
}) => {
  const { token, backendUrl } = useAuth();
  const { createChatRoom } = useSocket();

  const [groupName, setGroupName] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [usersList, setUsersList] = useState<any[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');

  // Fetch users when query changes or on initial mount
  useEffect(() => {
    const fetchUsers = async () => {
      setIsLoading(true);
      setError('');
      try {
        const response = await fetch(
          `${backendUrl}/api/users/search?query=${encodeURIComponent(searchQuery)}`,
          {
            headers: { Authorization: `Bearer ${token}` },
          }
        );
        const data = await response.json();
        if (response.ok) {
          setUsersList(data);
        }
      } catch (err) {
        console.warn('Failed to load user roster:', err);
      } finally {
        setIsLoading(false);
      }
    };

    const delayDebounce = setTimeout(fetchUsers, 300);
    return () => clearTimeout(delayDebounce);
  }, [searchQuery]);

  const toggleSelectMember = (userId: string) => {
    setSelectedIds((prev) =>
      prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId]
    );
  };

  const handleCreate = async () => {
    setError('');
    if (groupName.trim() === '') {
      setError('Please provide a group name.');
      return;
    }
    if (selectedIds.length === 0) {
      setError('Please select at least 1 member.');
      return;
    }

    setIsSubmitting(true);
    try {
      const room = await createChatRoom({
        isGroup: true,
        groupName: groupName.trim(),
        memberIds: selectedIds,
      });

      if (room) {
        onCreateSuccess(room.id);
      } else {
        setError('Failed to build group. Please check server status.');
      }
    } catch (err) {
      setError('An unexpected error occurred.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const renderUserItem = ({ item }: { item: any }) => {
    const isSelected = selectedIds.includes(item.id);
    return (
      <TouchableOpacity
        style={[styles.userRow, isSelected && styles.userRowSelected]}
        onPress={() => toggleSelectMember(item.id)}
        activeOpacity={0.7}
      >
        <Image source={{ uri: item.avatarUrl }} style={styles.userAvatar} />
        <Text style={styles.usernameText}>{item.username}</Text>
        <View style={[styles.checkbox, isSelected && styles.checkboxSelected]}>
          {isSelected && <Text style={styles.checkboxTick}>✓</Text>}
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      {/* Header Panel */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={onBack} activeOpacity={0.7}>
          <Text style={styles.backIcon}>←</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Create Group Chat</Text>
        <TouchableOpacity
          style={[
            styles.createButtonHeader,
            (groupName.trim() === '' || selectedIds.length === 0) && styles.createButtonDisabled,
          ]}
          onPress={handleCreate}
          disabled={groupName.trim() === '' || selectedIds.length === 0 || isSubmitting}
          activeOpacity={0.7}
        >
          {isSubmitting ? (
            <ActivityIndicator size="small" color={COLORS.textPrimary} />
          ) : (
            <Text style={styles.createText}>Create</Text>
          )}
        </TouchableOpacity>
      </View>

      <View style={styles.formContainer}>
        {error !== '' && (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>⚠️ {error}</Text>
          </View>
        )}

        {/* Group Name input */}
        <Text style={styles.label}>Group Name</Text>
        <TextInput
          style={styles.nameInput}
          placeholder="e.g. Developer Lounge"
          placeholderTextColor={COLORS.textMuted}
          value={groupName}
          onChangeText={setGroupName}
          autoCorrect={false}
        />

        {/* Member search bar */}
        <Text style={styles.label}>Add Members ({selectedIds.length} selected)</Text>
        <TextInput
          style={styles.searchInput}
          placeholder="🔍 Search users to add..."
          placeholderTextColor={COLORS.textMuted}
          value={searchQuery}
          onChangeText={setSearchQuery}
          autoCapitalize="none"
          autoCorrect={false}
        />
      </View>

      {/* Member picker list */}
      <View style={styles.listContainer}>
        {isLoading ? (
          <ActivityIndicator size="large" color={COLORS.primary} style={{ marginTop: 24 }} />
        ) : (
          <FlatList
            data={usersList}
            keyExtractor={(item) => item.id}
            renderItem={renderUserItem}
            ListEmptyComponent={
              <View style={styles.emptyBox}>
                <Text style={styles.emptyText}>
                  {searchQuery === '' ? 'Loading contacts roster...' : 'No users found matching search.'}
                </Text>
              </View>
            }
          />
        )}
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
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
  },
  backButton: {
    width: 32,
    height: 32,
    justifyContent: 'center',
    alignItems: 'center',
  },
  backIcon: {
    fontSize: 22,
    color: COLORS.primaryLight,
    fontWeight: 'bold',
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  createButtonHeader: {
    paddingHorizontal: 16,
    paddingVertical: 6,
    borderRadius: 14,
    backgroundColor: COLORS.primary,
    justifyContent: 'center',
    alignItems: 'center',
  },
  createButtonDisabled: {
    opacity: 0.5,
  },
  createText: {
    color: COLORS.textPrimary,
    fontWeight: '600',
    fontSize: 13,
  },
  formContainer: {
    padding: 20,
    backgroundColor: COLORS.surface,
    borderBottomWidth: 1,
    borderColor: COLORS.border,
  },
  errorBox: {
    backgroundColor: 'rgba(239, 68, 68, 0.1)',
    borderRadius: 8,
    padding: 10,
    borderWidth: 1,
    borderColor: COLORS.unreadBadge,
    marginBottom: 16,
  },
  errorText: {
    color: '#FCA5A5',
    fontSize: 13,
    fontWeight: '500',
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textSecondary,
    marginBottom: 6,
    marginLeft: 4,
  },
  nameInput: {
    height: 44,
    backgroundColor: COLORS.background,
    borderRadius: 10,
    paddingHorizontal: 14,
    color: COLORS.textPrimary,
    fontSize: 15,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: 16,
  },
  searchInput: {
    height: 40,
    backgroundColor: COLORS.background,
    borderRadius: 10,
    paddingHorizontal: 14,
    color: COLORS.textPrimary,
    fontSize: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  listContainer: {
    flex: 1,
  },
  userRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderColor: COLORS.border,
  },
  userRowSelected: {
    backgroundColor: 'rgba(99, 102, 241, 0.05)',
  },
  userAvatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    marginRight: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  usernameText: {
    fontSize: 15,
    fontWeight: '600',
    color: COLORS.textPrimary,
    flex: 1,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: COLORS.border,
    justifyContent: 'center',
    alignItems: 'center',
  },
  checkboxSelected: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  checkboxTick: {
    color: '#FFF',
    fontSize: 12,
    fontWeight: 'bold',
  },
  emptyBox: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 30,
  },
  emptyText: {
    color: COLORS.textSecondary,
    fontSize: 13,
  },
});
