import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  AppState,
  Image,
  Linking,
  Modal,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { type MediaAsset, type NoteMetadata, extractXhsUrl } from '@xhs-saver/shared';
import {
  buildProxyDownloadUrl,
  checkServerHealth,
  ParseApiError,
  parseXhsNote,
} from '../services/parseApi';
import {
  ensureGalleryPermission,
  saveAssetsBatch,
  saveSingleAssetToGallery,
} from '../services/mediaSaver';
import {
  addHistoryEntry,
  clearHistory,
  getDefaultSettings,
  type HistoryEntry,
  loadHistory,
  loadSavedAssetIds,
  loadSettings,
  markAssetsSaved,
  saveSettings,
} from '../storage/settings';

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
  const defaults = useMemo(() => getDefaultSettings(), []);
  const [input, setInput] = useState('');
  const [apiBaseUrl, setApiBaseUrl] = useState(defaults.apiBaseUrl);
  const [apiKey, setApiKey] = useState(defaults.apiKey);
  const [autoDetectClipboard, setAutoDetectClipboard] = useState(defaults.autoDetectClipboard);
  const [saveLiveVideo, setSaveLiveVideo] = useState(defaults.saveLiveVideo);
  const [showSettings, setShowSettings] = useState(false);
  const [healthStatus, setHealthStatus] = useState<string | null>(null);

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveProgress, setSaveProgress] = useState<{ done: number; total: number } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const [note, setNote] = useState<NoteMetadata | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [failedAssets, setFailedAssets] = useState<MediaAsset[]>([]);
  const [savedIds, setSavedIds] = useState<string[]>([]);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [previewAsset, setPreviewAsset] = useState<MediaAsset | null>(null);
  const [clipboardBannerUrl, setClipboardBannerUrl] = useState<string | null>(null);

  const lastCheckedClipRef = useRef<string>('');
  const settingsLoadedRef = useRef(false);

  const detectedUrl = extractXhsUrl(input);

  useEffect(() => {
    void (async () => {
      const [loadedSettings, loadedHistory, loadedSaved] = await Promise.all([
        loadSettings(),
        loadHistory(),
        loadSavedAssetIds(),
      ]);
      setApiBaseUrl(loadedSettings.apiBaseUrl);
      setApiKey(loadedSettings.apiKey);
      setAutoDetectClipboard(loadedSettings.autoDetectClipboard);
      setSaveLiveVideo(loadedSettings.saveLiveVideo);
      setHistory(loadedHistory);
      setSavedIds(loadedSaved);
      settingsLoadedRef.current = true;
    })();
  }, []);

  useEffect(() => {
    if (!settingsLoadedRef.current) {
      return;
    }
    void saveSettings({
      apiBaseUrl,
      apiKey,
      autoDetectClipboard,
      saveLiveVideo,
    });
  }, [apiBaseUrl, apiKey, autoDetectClipboard, saveLiveVideo]);

  const runParse = useCallback(
    async (rawText: string, overrideBaseUrl?: string, overrideApiKey?: string) => {
      setErrorMsg(null);
      setStatusMsg(null);
      setFailedAssets([]);
      const matched = extractXhsUrl(rawText);
      if (!matched) {
        setErrorMsg('未识别到有效的小红书链接（支持 xhslink.com 与 xiaohongshu.com）');
        return;
      }

      lastCheckedClipRef.current = matched;
      setClipboardBannerUrl(null);
      setLoading(true);
      try {
        const result = await parseXhsNote(
          rawText,
          overrideBaseUrl ?? apiBaseUrl,
          overrideApiKey ?? apiKey
        );
        setNote(result.data);
        setSelectedIds(result.data.assets.map((a) => a.id));
        const nextHistory = await addHistoryEntry(result.data);
        setHistory(nextHistory);
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      } catch (error) {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
        if (error instanceof ParseApiError) {
          setErrorMsg(`${error.message} [${error.code}]`);
        } else {
          setErrorMsg('无法连接解析服务器，请检查设置中的服务地址或网络状态');
        }
      } finally {
        setLoading(false);
      }
    },
    [apiBaseUrl, apiKey]
  );

  const checkClipboardForXhs = useCallback(async () => {
    if (!autoDetectClipboard) {
      return;
    }
    try {
      const clipText = await Clipboard.getStringAsync();
      const clipUrl = extractXhsUrl(clipText);
      if (clipUrl && clipUrl !== lastCheckedClipRef.current && clipUrl !== detectedUrl) {
        setClipboardBannerUrl(clipText);
      }
    } catch {
      // Clipboard access denied or unavailable
    }
  }, [autoDetectClipboard, detectedUrl]);

  useEffect(() => {
    void checkClipboardForXhs();
    const appStateSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        void checkClipboardForXhs();
      }
    });
    return () => {
      appStateSub.remove();
    };
  }, [checkClipboardForXhs]);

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

  const handlePaste = async () => {
    try {
      const text = await Clipboard.getStringAsync();
      if (!text.trim()) {
        Alert.alert('剪贴板为空', '请先在小红书点击“复制链接”后再粘贴。');
        return;
      }
      setInput(text);
      setErrorMsg(null);
      setClipboardBannerUrl(null);
    } catch {
      Alert.alert('无法读取剪贴板', '请手动长按输入框粘贴链接。');
    }
  };

  const handleTestConnection = async () => {
    setHealthStatus('正在检测连接...');
    const res = await checkServerHealth(apiBaseUrl);
    if (res.ok) {
      setHealthStatus(`连接正常 ✓（模块：${(res.modules ?? ['xhs']).join(', ')}）`);
    } else {
      setHealthStatus(`连接失败：${res.error ?? '未知错误'}`);
    }
  };

  const toggleAssetSelect = (assetId: string) => {
    setSelectedIds((prev) =>
      prev.includes(assetId) ? prev.filter((id) => id !== assetId) : [...prev, assetId]
    );
  };

  const toggleSelectAll = () => {
    if (!note) {
      return;
    }
    if (selectedIds.length === note.assets.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(note.assets.map((a) => a.id));
    }
  };

  const executeBatchSave = async (targetAssets: MediaAsset[]) => {
    if (targetAssets.length === 0) {
      Alert.alert('未选择图片', '请至少勾选一张图片后再保存。');
      return;
    }

    const granted = await ensureGalleryPermission();
    if (!granted) {
      Alert.alert('需要相册权限', '请授予保存图片到系统相册的权限后重试。', [
        { text: '取消', style: 'cancel' },
        { text: '去系统设置', onPress: () => void Linking.openSettings() },
      ]);
      return;
    }

    setSaving(true);
    setStatusMsg(null);
    setErrorMsg(null);
    setSaveProgress({ done: 0, total: targetAssets.length });

    try {
      const result = await saveAssetsBatch(
        targetAssets,
        { baseUrl: apiBaseUrl, apiKey, saveLiveVideo },
        (done, total) => setSaveProgress({ done, total })
      );

      if (result.succeededIds.length > 0) {
        const updatedSaved = await markAssetsSaved(result.succeededIds);
        setSavedIds(updatedSaved);
      }

      setFailedAssets(result.failed.map((f) => f.asset));

      if (result.failed.length === 0) {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        setStatusMsg(`已成功保存 ${result.succeededIds.length} 张无水印原图至相簿 XHSImageSaver`);
      } else {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
        setStatusMsg(
          `成功保存 ${result.succeededIds.length} 张，${result.failed.length} 张失败（可点击下方重试）`
        );
      }
    } finally {
      setSaving(false);
      setSaveProgress(null);
    }
  };

  const handleSaveSingle = async (asset: MediaAsset) => {
    const granted = await ensureGalleryPermission();
    if (!granted) {
      Alert.alert('需要相册权限', '请授予保存图片到系统相册的权限。', [
        { text: '取消', style: 'cancel' },
        { text: '去设置', onPress: () => void Linking.openSettings() },
      ]);
      return;
    }

    setSaving(true);
    try {
      await saveSingleAssetToGallery(asset, { baseUrl: apiBaseUrl, apiKey, saveLiveVideo });
      const updatedSaved = await markAssetsSaved([asset.id]);
      setSavedIds(updatedSaved);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      Alert.alert('保存成功', '已保存至系统相册 XHSImageSaver。');
    } catch (err) {
      const msg = err instanceof Error ? err.message : '保存失败';
      Alert.alert('保存失败', msg);
    } finally {
      setSaving(false);
    }
  };

  const getAssetDisplayUrl = (asset: MediaAsset): string => {
    return buildProxyDownloadUrl(apiBaseUrl, asset.originalUrl, asset.fileName, apiKey);
  };

  const selectedAssets = note ? note.assets.filter((a) => selectedIds.includes(a.id)) : [];

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <View style={styles.headerRow}>
          <View style={styles.headerTextWrap}>
            <Text style={styles.title}>小红书无水印存图</Text>
            <Text style={styles.subtitle}>支持小红书系统分享直达 · 无水印原图入相册</Text>
          </View>
          <TouchableOpacity
            style={styles.settingsChip}
            onPress={() => setShowSettings((prev) => !prev)}
          >
            <Text style={styles.settingsChipText}>{showSettings ? '收起设置' : '设置'}</Text>
          </TouchableOpacity>
        </View>

        {clipboardBannerUrl ? (
          <View style={styles.clipBanner}>
            <Text style={styles.clipBannerTitle}>检测到剪贴板中的小红书链接</Text>
            <Text style={styles.clipBannerText} numberOfLines={2}>
              {clipboardBannerUrl}
            </Text>
            <View style={styles.clipBannerActions}>
              <TouchableOpacity
                style={[styles.miniBtn, styles.miniBtnPrimary]}
                onPress={() => {
                  setInput(clipboardBannerUrl);
                  void runParse(clipboardBannerUrl);
                }}
              >
                <Text style={styles.miniBtnPrimaryText}>立即解析</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.miniBtn, styles.miniBtnGhost]}
                onPress={() => {
                  const ignored = extractXhsUrl(clipboardBannerUrl);
                  if (ignored) {
                    lastCheckedClipRef.current = ignored;
                  }
                  setClipboardBannerUrl(null);
                }}
              >
                <Text style={styles.miniBtnGhostText}>忽略</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : null}

        {showSettings ? (
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>服务端与存图设置</Text>
            <Text style={styles.label}>解析服务地址</Text>
            <TextInput
              style={styles.urlInput}
              value={apiBaseUrl}
              onChangeText={setApiBaseUrl}
              autoCapitalize="none"
              autoCorrect={false}
              placeholder="https://xhs.example.com"
            />

            <Text style={[styles.label, styles.labelSpacing]}>API Key</Text>
            <TextInput
              style={styles.urlInput}
              value={apiKey}
              onChangeText={setApiKey}
              autoCapitalize="none"
              autoCorrect={false}
              secureTextEntry
              placeholder="服务端 API_KEY（已内置默认配置）"
            />

            <View style={styles.switchRow}>
              <Text style={styles.switchLabel}>自动识别剪贴板链接</Text>
              <Switch value={autoDetectClipboard} onValueChange={setAutoDetectClipboard} />
            </View>

            <View style={styles.switchRow}>
              <Text style={styles.switchLabel}>实况图同时保存视频</Text>
              <Switch value={saveLiveVideo} onValueChange={setSaveLiveVideo} />
            </View>

            <TouchableOpacity style={styles.testBtn} onPress={() => void handleTestConnection()}>
              <Text style={styles.testBtnText}>测试服务端连接</Text>
            </TouchableOpacity>
            {healthStatus ? <Text style={styles.healthText}>{healthStatus}</Text> : null}
          </View>
        ) : null}

        <View style={styles.card}>
          <View style={styles.inputHead}>
            <Text style={styles.label}>小红书分享口令或链接</Text>
            <TouchableOpacity onPress={() => void handlePaste()}>
              <Text style={styles.pasteLink}>粘贴剪贴板</Text>
            </TouchableOpacity>
          </View>
          <TextInput
            style={styles.textArea}
            value={input}
            onChangeText={setInput}
            multiline
            numberOfLines={4}
            placeholder="在小红书点击「分享 -> 本应用」，或复制链接后粘贴到这里"
            textAlignVertical="top"
          />

          <Text style={styles.hint}>
            {detectedUrl ? `已识别链接: ${detectedUrl}` : '提示：在小红书分享菜单直接选本 App 可跳过粘贴'}
          </Text>

          <View style={styles.actions}>
            <TouchableOpacity
              style={[styles.button, styles.secondaryButton]}
              onPress={() => {
                setInput('');
                setNote(null);
                setErrorMsg(null);
                setStatusMsg(null);
                setFailedAssets([]);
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
          {statusMsg ? <Text style={styles.successText}>{statusMsg}</Text> : null}
        </View>

        {note ? (
          <View style={styles.card}>
            <View style={styles.noteHeader}>
              <View style={styles.noteTitleWrap}>
                <Text style={styles.noteTitle}>{note.title}</Text>
                <Text style={styles.noteMeta}>
                  作者：{note.author.nickname} · 共 {note.assets.length} 张素材
                </Text>
              </View>
              <TouchableOpacity style={styles.selectAllBtn} onPress={toggleSelectAll}>
                <Text style={styles.selectAllText}>
                  {selectedIds.length === note.assets.length ? '取消全选' : '全选'}
                </Text>
              </TouchableOpacity>
            </View>

            <View style={styles.grid}>
              {note.assets.map((asset) => {
                const isSelected = selectedIds.includes(asset.id);
                const isSaved = savedIds.includes(asset.id);
                return (
                  <View
                    key={asset.id}
                    style={[styles.assetCard, isSelected && styles.assetCardSelected]}
                  >
                    <TouchableOpacity
                      activeOpacity={0.85}
                      onPress={() => toggleAssetSelect(asset.id)}
                    >
                      <Image
                        source={{ uri: asset.previewUrl }}
                        style={styles.assetImage}
                        resizeMode="cover"
                      />
                      <View style={styles.checkPill}>
                        <Text style={styles.checkPillText}>{isSelected ? '✓' : ' '}</Text>
                      </View>
                      {isSaved ? (
                        <View style={styles.savedPill}>
                          <Text style={styles.savedPillText}>已保存</Text>
                        </View>
                      ) : null}
                    </TouchableOpacity>

                    <View style={styles.assetFooter}>
                      <Text style={styles.assetText}>
                        #{asset.index + 1} · {asset.width}×{asset.height}
                      </Text>
                      <View style={styles.footerRight}>
                        {asset.type === 'live_photo' ? (
                          <Text style={styles.liveBadge}>LIVE</Text>
                        ) : null}
                        <TouchableOpacity onPress={() => setPreviewAsset(asset)}>
                          <Text style={styles.zoomLink}>大图</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  </View>
                );
              })}
            </View>

            <TouchableOpacity
              style={[
                styles.saveBatchBtn,
                (saving || selectedAssets.length === 0) && styles.disabledButton,
              ]}
              disabled={saving || selectedAssets.length === 0}
              onPress={() => void executeBatchSave(selectedAssets)}
            >
              {saving ? (
                <View style={styles.savingRow}>
                  <ActivityIndicator color="#FFFFFF" size="small" />
                  <Text style={styles.saveBatchText}>
                    正在保存 {saveProgress ? `${saveProgress.done}/${saveProgress.total}` : '...'}
                  </Text>
                </View>
              ) : (
                <Text style={styles.saveBatchText}>
                  保存所选到相册（{selectedAssets.length} 张）
                </Text>
              )}
            </TouchableOpacity>

            {failedAssets.length > 0 && !saving ? (
              <TouchableOpacity
                style={styles.retryFailedBtn}
                onPress={() => void executeBatchSave(failedAssets)}
              >
                <Text style={styles.retryFailedText}>
                  重试失败图片（{failedAssets.length} 张）
                </Text>
              </TouchableOpacity>
            ) : null}
          </View>
        ) : null}

        {history.length > 0 ? (
          <View style={styles.card}>
            <View style={styles.noteHeader}>
              <Text style={styles.sectionTitle}>最近解析记录</Text>
              <TouchableOpacity
                onPress={() => {
                  void clearHistory().then(() => setHistory([]));
                }}
              >
                <Text style={styles.clearHistoryText}>清空历史</Text>
              </TouchableOpacity>
            </View>
            {history.map((item) => (
              <TouchableOpacity
                key={item.noteId}
                style={styles.historyRow}
                onPress={() => {
                  setNote(item.note);
                  setSelectedIds(item.note.assets.map((a) => a.id));
                  setFailedAssets([]);
                  setStatusMsg(null);
                  setErrorMsg(null);
                }}
              >
                <Image
                  source={{ uri: item.note.assets[0]?.previewUrl }}
                  style={styles.historyThumb}
                />
                <View style={styles.historyMeta}>
                  <Text style={styles.historyTitle} numberOfLines={1}>
                    {item.note.title}
                  </Text>
                  <Text style={styles.historySub}>
                    {item.note.author.nickname} · {item.note.assets.length} 张
                  </Text>
                </View>
              </TouchableOpacity>
            ))}
          </View>
        ) : null}
      </ScrollView>

      <Modal
        visible={Boolean(previewAsset)}
        transparent
        animationType="fade"
        onRequestClose={() => setPreviewAsset(null)}
      >
        <View style={styles.modalBackdrop}>
          <SafeAreaView style={styles.modalInner}>
            <View style={styles.modalTopBar}>
              <Text style={styles.modalInfo}>
                {previewAsset
                  ? `#${previewAsset.index + 1} · ${previewAsset.width}×${previewAsset.height}`
                  : ''}
              </Text>
              <TouchableOpacity onPress={() => setPreviewAsset(null)}>
                <Text style={styles.modalClose}>关闭</Text>
              </TouchableOpacity>
            </View>

            {previewAsset ? (
              <Image
                source={{ uri: getAssetDisplayUrl(previewAsset) }}
                style={styles.modalImage}
                resizeMode="contain"
              />
            ) : null}

            {previewAsset ? (
              <TouchableOpacity
                style={[styles.saveBatchBtn, saving && styles.disabledButton]}
                disabled={saving}
                onPress={() => void handleSaveSingle(previewAsset)}
              >
                <Text style={styles.saveBatchText}>
                  {saving ? '正在保存...' : '保存这张无水印原图到相册'}
                </Text>
              </TouchableOpacity>
            ) : null}
          </SafeAreaView>
        </View>
      </Modal>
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
    gap: 14,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 6,
  },
  headerTextWrap: {
    flex: 1,
    paddingRight: 10,
  },
  title: {
    fontSize: 22,
    fontWeight: '700',
    color: '#1A1D26',
  },
  subtitle: {
    marginTop: 3,
    fontSize: 12,
    color: '#6B7280',
  },
  settingsChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  settingsChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#374151',
  },
  clipBanner: {
    backgroundColor: '#FFF1F2',
    borderColor: '#FECDD3',
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
  },
  clipBannerTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#BE123C',
  },
  clipBannerText: {
    marginTop: 4,
    fontSize: 12,
    color: '#881337',
  },
  clipBannerActions: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 10,
  },
  miniBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
  },
  miniBtnPrimary: {
    backgroundColor: '#FF2442',
  },
  miniBtnPrimaryText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  miniBtnGhost: {
    backgroundColor: '#FFFFFF',
  },
  miniBtnGhostText: {
    color: '#4B5563',
    fontSize: 12,
    fontWeight: '600',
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
  sectionTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#111827',
    marginBottom: 8,
  },
  inputHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  pasteLink: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FF2442',
    marginBottom: 6,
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
    paddingVertical: 9,
    fontSize: 13,
    color: '#111827',
    backgroundColor: '#F9FAFB',
  },
  switchRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 12,
  },
  switchLabel: {
    fontSize: 13,
    color: '#374151',
  },
  testBtn: {
    marginTop: 12,
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: 'center',
    backgroundColor: '#F3F4F6',
  },
  testBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#1F2937',
  },
  healthText: {
    marginTop: 8,
    fontSize: 12,
    color: '#374151',
  },
  textArea: {
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 10,
    padding: 12,
    minHeight: 92,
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
    marginTop: 12,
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
    opacity: 0.6,
  },
  primaryButtonText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 15,
  },
  secondaryButtonText: {
    color: '#374151',
    fontWeight: '600',
    fontSize: 15,
  },
  errorText: {
    marginTop: 10,
    color: '#DC2626',
    fontSize: 13,
  },
  successText: {
    marginTop: 10,
    color: '#059669',
    fontSize: 13,
    fontWeight: '600',
  },
  noteHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 10,
  },
  noteTitleWrap: {
    flex: 1,
    paddingRight: 10,
  },
  noteTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#111827',
  },
  noteMeta: {
    marginTop: 3,
    fontSize: 12,
    color: '#6B7280',
  },
  selectAllBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#F3F4F6',
  },
  selectAllText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#374151',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  assetCard: {
    width: '48%',
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: '#F3F4F6',
    borderWidth: 2,
    borderColor: 'transparent',
  },
  assetCardSelected: {
    borderColor: '#FF2442',
  },
  assetImage: {
    width: '100%',
    aspectRatio: 0.75,
  },
  checkPill: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 36, 66, 0.92)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkPillText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 13,
  },
  savedPill: {
    position: 'absolute',
    top: 8,
    left: 8,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
    backgroundColor: 'rgba(5, 150, 105, 0.9)',
  },
  savedPillText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '700',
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
  footerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  liveBadge: {
    fontSize: 10,
    fontWeight: '700',
    color: '#FF2442',
  },
  zoomLink: {
    fontSize: 11,
    fontWeight: '700',
    color: '#2563EB',
  },
  saveBatchBtn: {
    marginTop: 14,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FF2442',
  },
  savingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  saveBatchText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  retryFailedBtn: {
    marginTop: 10,
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: 'center',
    backgroundColor: '#FEF3C7',
  },
  retryFailedText: {
    color: '#92400E',
    fontSize: 13,
    fontWeight: '700',
  },
  clearHistoryText: {
    fontSize: 12,
    color: '#6B7280',
  },
  historyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: '#F3F4F6',
  },
  historyThumb: {
    width: 44,
    height: 44,
    borderRadius: 8,
    backgroundColor: '#E5E7EB',
  },
  historyMeta: {
    flex: 1,
  },
  historyTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: '#111827',
  },
  historySub: {
    marginTop: 2,
    fontSize: 11,
    color: '#6B7280',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.94)',
    padding: 16,
  },
  modalInner: {
    flex: 1,
    justifyContent: 'space-between',
  },
  modalTopBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 8,
  },
  modalInfo: {
    color: '#E5E7EB',
    fontSize: 13,
  },
  modalClose: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  modalImage: {
    flex: 1,
    width: '100%',
    marginVertical: 12,
  },
});
