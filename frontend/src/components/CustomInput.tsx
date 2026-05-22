import React, { useState, useRef, useEffect } from 'react';
import {
  StyleSheet,
  View,
  TextInput,
  TouchableOpacity,
  Text,
  ActivityIndicator,
  Platform,
  Alert,
} from 'react-native';
import { COLORS } from '../theme/colors';
import { useAuth } from '../context/AuthContext';

interface CustomInputProps {
  onSendMessage: (content: string, type: 'TEXT' | 'IMAGE' | 'FILE', fileUrl?: string) => void;
  onSendTyping: (isTyping: boolean) => void;
}

export const CustomInput: React.FC<CustomInputProps> = ({
  onSendMessage,
  onSendTyping,
}) => {
  const { token, backendUrl } = useAuth();
  const [text, setText] = useState('');
  const [isUploading, setIsUploading] = useState(false);
  const isTypingRef = useRef(false);
  const typingTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // Clean up typing timeout on unmount
  useEffect(() => {
    return () => {
      if (typingTimeoutRef.current) {
        clearTimeout(typingTimeoutRef.current);
      }
    };
  }, []);

  // -------------------------------------------------------------
  // THROTTLED TYPING LOGIC
  // -------------------------------------------------------------
  const handleTextChange = (val: string) => {
    setText(val);

    if (!isTypingRef.current) {
      isTypingRef.current = true;
      onSendTyping(true); // Emit typing started
    }

    // Reset typing delay timeout
    if (typingTimeoutRef.current) {
      clearTimeout(typingTimeoutRef.current);
    }

    typingTimeoutRef.current = setTimeout(() => {
      isTypingRef.current = false;
      onSendTyping(false); // Emit typing stopped after 2s pause
    }, 2000);
  };

  const handleSend = () => {
    if (text.trim() === '') return;

    // Send text message
    onSendMessage(text.trim(), 'TEXT');
    setText('');

    // Instantly terminate typing state
    isTypingRef.current = false;
    onSendTyping(false);
    if (typingTimeoutRef.current) {
      clearTimeout(typingTimeoutRef.current);
    }
  };

  // -------------------------------------------------------------
  // CROSS-PLATFORM FILE UPLOAD LOGIC
  // -------------------------------------------------------------
  const uploadFileToServer = async (fileUri: string, fileName: string, fileType: string) => {
    if (!token) return;
    setIsUploading(true);

    try {
      const formData = new FormData();
      
      if (Platform.OS === 'web') {
        // Web utilizes standard Blobs
        const response = await fetch(fileUri);
        const blob = await response.blob();
        formData.append('file', blob, fileName);
      } else {
        // Mobile utilizes native file format pointers
        formData.append('file', {
          uri: Platform.OS === 'android' ? fileUri : fileUri.replace('file://', ''),
          name: fileName || `upload-${Date.now()}`,
          type: fileType || 'application/octet-stream',
        } as any);
      }

      const res = await fetch(`${backendUrl}/api/media/upload`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body: formData,
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Upload failed');

      console.log('✅ File uploaded successfully:', data.url);

      // Send the uploaded media as a message
      onSendMessage(fileName, data.type, data.url);

    } catch (err: any) {
      console.error('Upload error:', err);
      if (Platform.OS === 'web') {
        alert(`Media Upload Failed: ${err.message}`);
      } else {
        Alert.alert('Upload Error', err.message || 'Failed to upload media attachment.');
      }
    } finally {
      setIsUploading(false);
    }
  };

  // -------------------------------------------------------------
  // MULTI-PLATFORM MEDIA PICKER SELECTION (Fallback to DOM)
  // -------------------------------------------------------------
  const pickMedia = async (mode: 'IMAGE' | 'FILE') => {
    if (Platform.OS === 'web') {
      // 1. Web Fallback: Create vanilla HTML file input node to guarantee browser compat
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = mode === 'IMAGE' ? 'image/*' : '*/*';
      
      input.onchange = async (e: any) => {
        const file = e.target.files?.[0];
        if (file) {
          const fileUrl = URL.createObjectURL(file);
          await uploadFileToServer(fileUrl, file.name, file.type);
        }
      };
      input.click();
    } else {
      try {
        // 2. Mobile: Attempt lazy load Expo ImagePicker or DocumentPicker modules dynamically
        if (mode === 'IMAGE') {
          const ImagePicker = require('expo-image-picker');
          // Check permissions
          const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
          if (status !== 'granted') {
            Alert.alert('Permission Denied', 'Camera roll access is required.');
            return;
          }

          const result = await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ImagePicker.MediaTypeOptions.Images,
            quality: 0.8,
          });

          if (!result.canceled && result.assets?.[0]) {
            const asset = result.assets[0];
            await uploadFileToServer(
              asset.uri,
              asset.fileName || `img-${Date.now()}.jpg`,
              asset.mimeType || 'image/jpeg'
            );
          }
        } else {
          const DocumentPicker = require('expo-document-picker');
          const result = await DocumentPicker.getDocumentAsync({
            type: '*/*',
          });

          if (!result.canceled && result.assets?.[0]) {
            const asset = result.assets[0];
            await uploadFileToServer(
              asset.uri,
              asset.name,
              asset.mimeType || 'application/octet-stream'
            );
          }
        }
      } catch (err) {
        console.error('Native Picker Error, attempting standard upload picker:', err);
        Alert.alert('Native Feature Unavailable', 'Running in standard fallback emulator mode.');
      }
    }
  };

  return (
    <View style={styles.container}>
      {/* File Upload Progress */}
      {isUploading ? (
        <View style={styles.uploadingState}>
          <ActivityIndicator size="small" color={COLORS.primary} />
          <Text style={styles.uploadingText}>Sending attachment...</Text>
        </View>
      ) : (
        <View style={styles.inputRow}>
          {/* Quick Attachment Triggers */}
          <TouchableOpacity
            style={styles.attachmentButton}
            onPress={() => pickMedia('IMAGE')}
            activeOpacity={0.7}
          >
            <Text style={styles.attachmentIcon}>🖼️</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.attachmentButton}
            onPress={() => pickMedia('FILE')}
            activeOpacity={0.7}
          >
            <Text style={styles.attachmentIcon}>📎</Text>
          </TouchableOpacity>

          {/* Text Input Panel */}
          <TextInput
            style={styles.input}
            placeholder="Type a message..."
            placeholderTextColor={COLORS.textMuted}
            value={text}
            onChangeText={handleTextChange}
            onSubmitEditing={handleSend}
            multiline={false}
          />

          {/* Send Trigger */}
          <TouchableOpacity
            style={[
              styles.sendButton,
              text.trim() === '' ? styles.sendButtonDisabled : styles.sendButtonActive,
            ]}
            onPress={handleSend}
            disabled={text.trim() === ''}
            activeOpacity={0.7}
          >
            <Text style={styles.sendButtonText}>Send</Text>
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    padding: 10,
    backgroundColor: COLORS.background,
    borderTopWidth: 1,
    borderColor: COLORS.border,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  attachmentButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: COLORS.surface,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 6,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  attachmentIcon: {
    fontSize: 16,
  },
  input: {
    flex: 1,
    height: 38,
    backgroundColor: COLORS.surface,
    borderRadius: 19,
    paddingHorizontal: 16,
    color: COLORS.textPrimary,
    fontSize: 15,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginRight: 8,
  },
  sendButton: {
    height: 38,
    borderRadius: 19,
    paddingHorizontal: 16,
    justifyContent: 'center',
    alignItems: 'center',
  },
  sendButtonDisabled: {
    backgroundColor: COLORS.surface,
    borderColor: COLORS.border,
    borderWidth: 1,
  },
  sendButtonActive: {
    backgroundColor: COLORS.primary,
  },
  sendButtonText: {
    color: COLORS.textPrimary,
    fontWeight: '600',
    fontSize: 14,
  },
  uploadingState: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 38,
  },
  uploadingText: {
    color: COLORS.textSecondary,
    fontSize: 14,
    marginLeft: 8,
  },
});
