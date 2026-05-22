import React from 'react';
import { StyleSheet, View, Text, Image, TouchableOpacity, Linking, Platform } from 'react-native';
import { COLORS } from '../theme/colors';
import { MessageType } from '../context/SocketContext';

interface MessageBubbleProps {
  message: MessageType;
  currentUserId: string;
  isGroup?: boolean;
}

export const MessageBubble: React.FC<MessageBubbleProps> = ({
  message,
  currentUserId,
  isGroup = false,
}) => {
  const isOutgoing = message.senderId === currentUserId;
  const isMediaImage = message.type === 'IMAGE' && message.fileUrl;
  const isMediaFile = message.type === 'FILE' && message.fileUrl;

  // -------------------------------------------------------------
  // TICK RESOLVER STATE MACHINE
  // -------------------------------------------------------------
  const getTickState = (): 'SENT' | 'DELIVERED' | 'READ' => {
    if (!message.statuses || message.statuses.length === 0) {
      return 'SENT';
    }

    const statuses = message.statuses;
    // Check if every recipient has read it
    const allRead = statuses.every((s) => s.status === 'READ');
    if (allRead) return 'READ';

    // Check if at least one recipient has received it (delivered or read)
    const anyDelivered = statuses.some((s) => s.status === 'DELIVERED' || s.status === 'READ');
    if (anyDelivered) return 'DELIVERED';

    return 'SENT';
  };

  // Format message time (e.g. 10:24 AM)
  const formatTime = (dateStr: string) => {
    try {
      const date = new Date(dateStr);
      return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } catch (e) {
      return '';
    }
  };

  const handleOpenFile = () => {
    if (message.fileUrl) {
      if (Platform.OS === 'web') {
        window.open(message.fileUrl, '_blank');
      } else {
        Linking.openURL(message.fileUrl);
      }
    }
  };

  const tickState = getTickState();

  return (
    <View style={[styles.wrapper, isOutgoing ? styles.wrapperRight : styles.wrapperLeft]}>
      {/* Sender name for group chats */}
      {isGroup && !isOutgoing && (
        <Text style={styles.senderText}>{message.sender.username}</Text>
      )}

      <View
        style={[
          styles.bubble,
          isOutgoing ? styles.bubbleOutgoing : styles.bubbleIncoming,
          isMediaImage && styles.bubbleImage,
        ]}
      >
        {/* Render Inline Image Attachment */}
        {isMediaImage && (
          <TouchableOpacity activeOpacity={0.8} onPress={handleOpenFile}>
            <Image
              source={{ uri: message.fileUrl }}
              style={styles.attachedImage}
              resizeMode="cover"
            />
          </TouchableOpacity>
        )}

        {/* Render Document File Attachment */}
        {isMediaFile && (
          <TouchableOpacity
            style={styles.fileCard}
            activeOpacity={0.7}
            onPress={handleOpenFile}
          >
            <View style={styles.fileIconBox}>
              <Text style={styles.fileIconText}>📄</Text>
            </View>
            <View style={styles.fileInfo}>
              <Text style={styles.fileName} numberOfLines={1}>
                {message.content || 'Attached File'}
              </Text>
              <Text style={styles.fileDownloadText}>Tap to open / download</Text>
            </View>
          </TouchableOpacity>
        )}

        {/* Render Text Content (unless it is a pure file card without captions) */}
        {(!isMediaFile || (isMediaFile && message.content === '')) && (
          <Text style={styles.messageText}>{message.content}</Text>
        )}

        {/* Status footer with Time & Double Ticks */}
        <View style={styles.footer}>
          <Text style={styles.timeText}>{formatTime(message.createdAt)}</Text>
          
          {isOutgoing && (
            <View style={styles.tickBox}>
              {tickState === 'SENT' && (
                <Text style={[styles.tickText, { color: COLORS.tickSent }]}>✓</Text>
              )}
              {tickState === 'DELIVERED' && (
                <Text style={[styles.tickText, { color: COLORS.tickDelivered }]}>✓✓</Text>
              )}
              {tickState === 'READ' && (
                <Text style={[styles.tickText, { color: COLORS.tickRead }]}>✓✓</Text>
              )}
            </View>
          )}
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    marginVertical: 4,
    maxWidth: '80%',
  },
  wrapperRight: {
    alignSelf: 'flex-end',
    alignItems: 'flex-end',
  },
  wrapperLeft: {
    alignSelf: 'flex-start',
    alignItems: 'flex-start',
  },
  senderText: {
    fontSize: 11,
    color: COLORS.primaryLight,
    marginBottom: 2,
    marginLeft: 6,
    fontWeight: '600',
  },
  bubble: {
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: 4,
    borderRadius: 16,
    position: 'relative',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 1,
    elevation: 1,
  },
  bubbleOutgoing: {
    backgroundColor: COLORS.primary,
    borderTopRightRadius: 2,
  },
  bubbleIncoming: {
    backgroundColor: COLORS.surface,
    borderTopLeftRadius: 2,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  bubbleImage: {
    paddingHorizontal: 4,
    paddingTop: 4,
    paddingBottom: 4,
  },
  messageText: {
    fontSize: 15,
    color: COLORS.textPrimary,
    lineHeight: 20,
  },
  attachedImage: {
    width: 240,
    height: 180,
    borderRadius: 12,
    marginBottom: 4,
  },
  fileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.background,
    borderRadius: 10,
    padding: 8,
    width: 240,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: 4,
  },
  fileIconBox: {
    width: 36,
    height: 36,
    borderRadius: 8,
    backgroundColor: COLORS.surface,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 8,
  },
  fileIconText: {
    fontSize: 18,
  },
  fileInfo: {
    flex: 1,
  },
  fileName: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  fileDownloadText: {
    fontSize: 10,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    marginTop: 4,
    alignSelf: 'flex-end',
  },
  timeText: {
    fontSize: 10,
    color: COLORS.textSecondary,
    opacity: 0.7,
  },
  tickBox: {
    marginLeft: 4,
  },
  tickText: {
    fontSize: 11,
    fontWeight: 'bold',
  },
});
