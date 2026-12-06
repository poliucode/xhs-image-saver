import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Linking,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { type NoteMetadata, extractXhsUrl } from '@xhs-saver/shared';
import { DEFAULT_API_BASE_URL, DEFAULT_API_KEY } from '../config/api';
import { ParseApiError, parseXhsNote } from '../services/parseApi';

function extractInputFromDeepLink(url: string | null | undefined): string | null {
  if (!url) {
    return null;
  }
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'xhssaver:') {
      return null;
    }
    const rawInput = parsed.searchParams.get('input') || parsed.searchParams.get('url');
    return rawInput ? rawInput.trim() : null;
  } catch {
    return null;
  }
}

export function HomeScreen() {
  const [input, setInput] = useState('');
  const [apiBaseUrl, setApiBaseUrl] = useState(DEFAULT_API_BASE_URL);
  const [apiKey, setApiKey] = useState(DEFAULT_API_KEY);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [note, setNote] = useState<NoteMetadata | null>(null);

  const detectedUrl = extractXhsUrl(input);

  const runParse = useCallback(
    async (rawText: string) => {
      setErrorMsg(null);
      const matched = extractXhsUrl(rawText);
      if (!matched) {
        setErrorMsg('未识别到有效的小红书链接（支持 xhslink.com 与 xiaohongshu.com）');
        return;
      }

      setLoading(true);
      try {
        const result = await parseXhsNote(rawText, apiBaseUrl, apiKey);
        setNote(result.data);
      } catch (error) {
        if (error instanceof ParseApiError) {
          setErrorMsg(`${error.message} [${error.code}]`);
        } else {
          setErrorMsg('无法连接解析服务器，请检查后端地址或网络状态');
        }
      } finally {
        setLoading(false);
      }
    },
    [apiBaseUrl, apiKey]
  );

  useEffect(() => {
    const handleIncomingUrl = (url: string | null | undefined) => {
      const deepLinkInput = extractInputFromDeepLink(url);
      if (deepLinkInput) {
        setInput(deepLinkInput);
        void runParse(deepLinkInput);
      }
    };

    void Linking.getInitialURL().then(handleIncomingUrl);
    const subscription = Linking.addEventListener('url', (event) => {
      handleIncomingUrl(event.url);
    });

    return () => {
      subscription.remove();
    };
  }, [runParse]);

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.container}>
        <View style={styles.header}>
          <Text style={styles.title}>小红书无水印存图</Text>
          <Text style={styles.subtitle}>iOS & Android 跨平台无水印原图保存工具</Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.label}>解析服务地址</Text>
          <TextInput
            style={styles.urlInput}
            value={apiBaseUrl}
            onChangeText={setApiBaseUrl}
            autoCapitalize="none"
            autoCorrect={false}
            placeholder="https://xhs.example.com"
          />

          <Text style={[styles.label, styles.labelSpacing]}>API Key（如服务端已开启鉴权）</Text>
          <TextInput
            style={styles.urlInput}
            value={apiKey}
            onChangeText={setApiKey}
            autoCapitalize="none"
            autoCorrect={false}
            secureTextEntry
            placeholder="可选，服务端未设置 API_KEY 时可留空"
          />

          <Text style={[styles.label, styles.labelSpacing]}>小红书分享口令或链接</Text>
          <TextInput
            style={styles.textArea}
            value={input}
            onChangeText={setInput}
            multiline
            numberOfLines={4}
            placeholder="粘贴小红书分享文案、链接，或通过 iOS 快捷指令唤起"
            textAlignVertical="top"
          />

          <Text style={styles.hint}>
            {detectedUrl ? `已识别链接: ${detectedUrl}` : '等待输入包含小红书域名的有效链接'}
          </Text>

          <View style={styles.actions}>
            <TouchableOpacity
              style={[styles.button, styles.secondaryButton]}
              onPress={() => {
                setInput('');
                setNote(null);
                setErrorMsg(null);
              }}
            >
              <Text style={styles.secondaryButtonText}>清空</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.button, styles.primaryButton, loading && styles.disabledButton]}
              onPress={() => void runParse(input)}
              disabled={loading}
            >
              {loading ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.primaryButtonText}>解析无水印原图</Text>
              )}
            </TouchableOpacity>
          </View>

          {errorMsg ? <Text style={styles.errorText}>{errorMsg}</Text> : null}
        </View>

        {note ? (
          <View style={styles.card}>
            <Text style={styles.noteTitle}>{note.title}</Text>
            <Text style={styles.noteMeta}>
              作者：{note.author.nickname} · 共 {note.assets.length} 张素材
            </Text>

            <View style={styles.grid}>
              {note.assets.map((asset) => (
                <View key={asset.id} style={styles.assetCard}>
                  <Image source={{ uri: asset.previewUrl }} style={styles.assetImage} />
                  <View style={styles.assetFooter}>
                    <Text style={styles.assetText}>
                      #{asset.index + 1} · {asset.width}x{asset.height}
                    </Text>
                    {asset.type === 'live_photo' ? (
                      <Text style={styles.liveBadge}>LIVE</Text>
                    ) : null}
                  </View>
                </View>
              ))}
            </View>
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#F6F7FB',
  },
  container: {
    padding: 16,
    gap: 16,
  },
  header: {
    paddingTop: 8,
  },
  title: {
    fontSize: 24,
    fontWeight: '700',
    color: '#1A1D26',
  },
  subtitle: {
    marginTop: 4,
    fontSize: 13,
    color: '#6B7280',
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: '#374151',
    marginBottom: 6,
  },
  labelSpacing: {
    marginTop: 12,
  },
  urlInput: {
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: '#111827',
    backgroundColor: '#F9FAFB',
  },
  textArea: {
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 10,
    padding: 12,
    minHeight: 100,
    fontSize: 14,
    color: '#111827',
    backgroundColor: '#F9FAFB',
  },
  hint: {
    marginTop: 8,
    fontSize: 12,
    color: '#6B7280',
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 14,
  },
  button: {
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryButton: {
    flex: 2,
    backgroundColor: '#FF2442',
  },
  secondaryButton: {
    flex: 1,
    backgroundColor: '#F3F4F6',
  },
  disabledButton: {
    opacity: 0.65,
  },
  primaryButtonText: {
    color: '#FFFFFF',
    fontWeight: '600',
    fontSize: 15,
  },
  secondaryButtonText: {
    color: '#374151',
    fontWeight: '600',
    fontSize: 15,
  },
  errorText: {
    marginTop: 12,
    color: '#DC2626',
    fontSize: 13,
  },
  noteTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#111827',
  },
  noteMeta: {
    marginTop: 4,
    marginBottom: 12,
    fontSize: 13,
    color: '#6B7280',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  assetCard: {
    width: '48%',
    borderRadius: 10,
    overflow: 'hidden',
    backgroundColor: '#F3F4F6',
  },
  assetImage: {
    width: '100%',
    aspectRatio: 0.75,
  },
  assetFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 8,
  },
  assetText: {
    fontSize: 11,
    color: '#4B5563',
  },
  liveBadge: {
    fontSize: 10,
    fontWeight: '700',
    color: '#FF2442',
  },
});
