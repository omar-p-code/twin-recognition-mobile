/**
 * Main compare screen.
 *
 * Model integration:
 *  - When assets/model/model.tflite is present the app uses real TensorFlow Lite inference
 *  - Without it the app falls back to simulation (shows "DEMO" in header)
 *
 * To go from simulation → real model:
 *  1. Train:   cd twin-recognition && python main.py --train
 *  2. Export:  python export_tflite.py
 *  3. Copy:    cp checkpoints/model.tflite ../assets/model/model.tflite
 *              cp checkpoints/thresholds.json ../assets/model/thresholds.json
 *  4. Rebuild the app (uses react-native-fast-tflite)
 */

import { Feather } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Haptics from "expo-haptics";
import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";


import { SubjectCard } from "@/components/SubjectCard";
import { ResultCard, MatchLabel } from "@/components/ResultCard";
import { useColors } from "@/hooks/useColors";

const HISTORY_KEY = "twin_history";

interface HistoryEntry {
  id: string;
  label: MatchLabel;
  confidence: number;
  distance: number;
  timestamp: number;
}

// ─── Model loading ────────────────────────────────────────────────────────────
// Try to load the TensorFlow Lite model dynamically.
// If the file is not present or react-native-fast-tflite is unavailable, fall back to simulation.
let compareImages: ((a: string, b: string) => Promise<{ label: MatchLabel; confidence: number; distance: number }>) | null = null;
let modelLoadAttempted = false;

async function tryLoadModel(): Promise<boolean> {
  if (modelLoadAttempted) return compareImages !== null;
  modelLoadAttempted = true;


  try {
    const mod = await import("@/inference/model");
    const ok = await mod.loadModel();
    if (ok) {
      compareImages = async (a, b) => {
        const r = await mod.compareImages(a, b);
        return r;
      };
      console.log("[CompareScreen] ✅ Real model loaded successfully");
      return true;
    } else {
      console.warn("[CompareScreen] ⚠️ Model load returned false");
      return false;
    }
  } catch (error: any) {
    console.error("[CompareScreen] ❌ Failed to load model:", error?.message);
    return false;
  }
}

function simulateInference(
  _a: string,
  _b: string
): Promise<{ label: MatchLabel; confidence: number; distance: number }> {
  return new Promise((resolve) => {
    setTimeout(() => {
      const distance = Math.random() * 1.2;
      let label: MatchLabel;
      let confidence: number;
      if (distance < 0.35) {
        label = "same_person";
        confidence = 95 - (distance / 0.35) * 15;
      } else if (distance < 0.60) {
        label = "twins";
        confidence = 82 - ((distance - 0.35) / 0.25) * 20;
      } else {
        label = "different";
        confidence = 90 - ((distance - 0.60) / 0.6) * 30;
      }
      resolve({ label, confidence: Math.max(55, Math.min(97, confidence)), distance });
    }, 1600);
  });
}

// ─── Pulsing status dot ───────────────────────────────────────────────────────
function PulsingDot({ color }: { color: string }) {
  const scale = useSharedValue(1);
  const opacity = useSharedValue(1);

  useEffect(() => {
    scale.value = withRepeat(
      withSequence(withTiming(1.5, { duration: 700 }), withTiming(1, { duration: 700 })),
      -1,
      false
    );
    opacity.value = withRepeat(
      withSequence(withTiming(0.3, { duration: 700 }), withTiming(1, { duration: 700 })),
      -1,
      false
    );
  }, []);

  const style = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
    opacity: opacity.value,
  }));

  return (
    <Animated.View
      style={[{ width: 7, height: 7, borderRadius: 3.5, backgroundColor: color }, style]}
    />
  );
}

// ─── Debug function for model loading ─────────────────────────────────────────
// const debugModelLoading = async () => {
//   console.log("=== [DEBUG] Starting TensorFlow Lite model load ===");

//   try {
//     // Check if model file exists in the bundle
//     const modelModule = require("../assets/model/model.tflite");
//     console.log("✓ Model module exists:", !!modelModule);

//     // Check thresholds file
//     const thresholds = require("../assets/model/thresholds.json");
//     console.log("✓ Thresholds loaded:", thresholds);

//     // Try to load model
//     const mod = await import("@/inference/model_old");
//     console.log("✓ Model module imported:", !!mod);
//     const loaded = await mod.loadModel();
//     console.log("Model load result:", loaded);
//     console.log("Model ready:", mod.isModelReady());
//     console.log("Error:", mod.getModelError());

//     // Test TFLite directly
//     const tflite = await import("react-native-fast-tflite");
//     console.log("✓ react-native-fast-tflite loaded:", !!tflite);

//     // Try to get model as asset
//     const { Asset } = await import("expo-asset");
//     const asset = Asset.fromModule(require("../assets/model/model.tflite"));
//     await asset.downloadAsync();
//     console.log("✓ Asset downloaded:", asset.localUri);

//   } catch (e: any) {
//     console.error("[DEBUG] ERROR:", e?.message);
//   }
// };



// ─── Main screen ──────────────────────────────────────────────────────────────

export default function CompareScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();

  const [imageA, setImageA] = useState<string | null>(null);
  const [imageB, setImageB] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [result, setResult] = useState<{
    label: MatchLabel;
    confidence: number;
    distance: number;
  } | null>(null);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [modelLive, setModelLive] = useState(false);
  const [modelChecked, setModelChecked] = useState(false);

  // Try to load TensorFlow Lite model on mount
  // useEffect(() => {
  //   // debugModelLoading();
  //   tryLoadModel().then((ok) => {
  //     setModelLive(ok);
  //     setModelChecked(true);
  //     console.log(`[CompareScreen] Model load completed: ${ok ? "LIVE" : "DEMO"} mode`);
  //   });
  //   AsyncStorage.getItem(HISTORY_KEY).then((raw) => {
  //     if (raw) setHistory(JSON.parse(raw));
  //   });
  // }, []);

  // Try to load server model on mount
  useEffect(() => {
    tryLoadModel()
      .then((ok) => {
        setModelLive(ok);
        setModelChecked(true);
        console.log(`[CompareScreen] Model load completed: ${ok ? "LIVE" : "DEMO"} mode`);
      })
      .catch((err) => {
        console.error("[CompareScreen] loadModel error:", err);
        setModelLive(false);
        setModelChecked(true);
      });
    AsyncStorage.getItem(HISTORY_KEY).then((raw) => {
      if (raw) setHistory(JSON.parse(raw));
    });
  }, []);

  async function saveToHistory(entry: HistoryEntry) {
    const updated = [entry, ...history].slice(0, 20);
    setHistory(updated);
    await AsyncStorage.setItem(HISTORY_KEY, JSON.stringify(updated));
  }

  const canAnalyze = !!imageA && !!imageB && !analyzing;

  async function handleAnalyze() {
    if (!imageA || !imageB) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setAnalyzing(true);
    setResult(null);
    try {
      const infer = compareImages ?? simulateInference;
      const r = await infer(imageA, imageB);
      setResult(r);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      await saveToHistory({
        id: Date.now().toString() + Math.random().toString(36).slice(2, 7),
        ...r,
        timestamp: Date.now(),
      });
    } catch (error: any) {
      console.error("[CompareScreen] Analysis error:", error?.message);
    } finally {
      setAnalyzing(false);
    }
  }

  function handleReset() {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setImageA(null);
    setImageB(null);
    setResult(null);
  }

  const topPadding = Platform.OS === "web" ? 67 : insets.top;
  const bottomPadding = Platform.OS === "web" ? 34 : insets.bottom;

  const statusColor = modelLive ? colors.primary : colors.warning;
  const statusLabel = !modelChecked ? "LOADING" : modelLive ? "LIVE MODEL" : "DEMO";

  const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },

    header: {
      paddingTop: topPadding + 12,
      paddingHorizontal: 20,
      paddingBottom: 14,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
    },
    headerLeft: { flexDirection: "row", alignItems: "center", gap: 10 },
    iconCircle: {
      width: 36,
      height: 36,
      borderRadius: 10,
      backgroundColor: colors.primary + "20",
      alignItems: "center",
      justifyContent: "center",
      borderWidth: 1,
      borderColor: colors.primary + "40",
    },
    headerTitle: {
      fontSize: 18,
      fontWeight: "700" as const,
      color: colors.foreground,
      fontFamily: "Inter_700Bold",
    },
    headerSub: {
      fontSize: 11,
      color: colors.mutedForeground,
      fontFamily: "Inter_400Regular",
    },
    statusRow: { flexDirection: "row", alignItems: "center", gap: 6 },
    statusText: {
      fontSize: 10,
      color: statusColor,
      fontFamily: "Inter_600SemiBold",
      letterSpacing: 1,
    },

    scroll: { flex: 1 },
    scrollContent: { padding: 16, gap: 12, paddingBottom: bottomPadding + 16 },

    // Demo banner — shown when model is not loaded
    demoBanner: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      backgroundColor: colors.warning + "14",
      borderWidth: 1,
      borderColor: colors.warning + "30",
      borderRadius: colors.radius - 4,
      paddingHorizontal: 12,
      paddingVertical: 10,
    },
    demoBannerText: {
      flex: 1,
      fontSize: 12,
      color: colors.warning,
      fontFamily: "Inter_500Medium",
      lineHeight: 17,
    },

    cardsRow: { flexDirection: "row", gap: 10 },
    cardWrap: { flex: 1 },

    vsDivider: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 4 },
    vsLine: { flex: 1, height: 1, backgroundColor: colors.border },
    vsBadge: {
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 20,
      paddingHorizontal: 12,
      paddingVertical: 4,
    },
    vsText: {
      fontSize: 10,
      fontWeight: "700" as const,
      color: colors.mutedForeground,
      letterSpacing: 2,
      fontFamily: "Inter_700Bold",
    },

    analyzeButton: { borderRadius: colors.radius, overflow: "hidden" },
    analyzeButtonInner: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 8,
      paddingVertical: 16,
      backgroundColor: colors.primary,
    },
    analyzeButtonDisabled: { backgroundColor: colors.muted },
    analyzeButtonText: {
      fontSize: 14,
      fontWeight: "800" as const,
      color: "#000",
      letterSpacing: 1,
      fontFamily: "Inter_700Bold",
    },
    analyzeButtonTextDisabled: { color: colors.mutedForeground },

    resetButton: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 6,
      paddingVertical: 12,
    },
    resetText: { fontSize: 12, color: colors.mutedForeground, fontFamily: "Inter_500Medium" },

    sectionTitle: {
      fontSize: 11,
      fontWeight: "700" as const,
      letterSpacing: 2,
      textTransform: "uppercase" as const,
      color: colors.mutedForeground,
      fontFamily: "Inter_700Bold",
      marginBottom: 6,
    },
    historyCard: {
      backgroundColor: colors.card,
      borderRadius: colors.radius - 4,
      padding: 12,
      borderWidth: 1,
      borderColor: colors.border,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginBottom: 6,
    },
    historyLabel: { fontSize: 13, fontWeight: "600" as const, fontFamily: "Inter_600SemiBold" },
    historyTime: {
      fontSize: 10,
      color: colors.mutedForeground,
      fontFamily: "Inter_400Regular",
      marginTop: 2,
    },
    historyConf: { fontSize: 16, fontWeight: "700" as const, fontFamily: "Inter_700Bold" },
    emptyHistory: { paddingVertical: 20, alignItems: "center" },
    emptyText: { fontSize: 13, color: colors.mutedForeground, fontFamily: "Inter_400Regular" },

    footer: {
      paddingBottom: bottomPadding,
      paddingHorizontal: 20,
      paddingTop: 8,
      borderTopWidth: 1,
      borderTopColor: colors.border,
      flexDirection: "row",
      justifyContent: "space-between",
    },
    footerText: { fontSize: 10, color: colors.mutedForeground, fontFamily: "Inter_400Regular" },
  });

  const LABEL_COLORS: Record<NonNullable<MatchLabel>, string> = {
    same_person: colors.success,
    twins: colors.warning,
    different: colors.destructive,
  };
  const LABEL_NAMES: Record<NonNullable<MatchLabel>, string> = {
    same_person: "Same Person",
    twins: "Likely Twins",
    different: "Different",
  };

  return (
    <View style={styles.container}>
      {/* ── Header ──────────────────────────────────────────────────── */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <View style={styles.iconCircle}>
            <Feather name="cpu" size={18} color={colors.primary} />
          </View>
          <View>
            <Text style={styles.headerTitle}>Twin Recognition</Text>
            <Text style={styles.headerSub}>Biometric Face Analysis</Text>
          </View>
        </View>
        <View style={styles.statusRow}>
          <PulsingDot color={statusColor} />
          <Text style={styles.statusText}>{statusLabel}</Text>
        </View>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* ── Demo banner (hidden when real model is loaded) ───────── */}
        {modelChecked && !modelLive && (
          <View style={styles.demoBanner}>
            <Feather name="info" size={14} color={colors.warning} />
            <Text style={styles.demoBannerText}>
              Running in demo mode — add{" "}
              <Text style={{ fontFamily: "Inter_700Bold" }}>model.tflite</Text> to
              assets/model/ and rebuild to enable real AI inference.
            </Text>
          </View>
        )}

        {/* ── Subject photo cards ──────────────────────────────────── */}
        <View style={styles.cardsRow}>
          <View style={styles.cardWrap}>
            <SubjectCard
              label="Subject A"
              accentColor={colors.primary}
              imageUri={imageA}
              onImageSelected={setImageA}
            />
          </View>
          <View style={styles.cardWrap}>
            <SubjectCard
              label="Subject B"
              accentColor={colors.accent}
              imageUri={imageB}
              onImageSelected={setImageB}
            />
          </View>
        </View>

        {/* ── VS divider ───────────────────────────────────────────── */}
        <View style={styles.vsDivider}>
          <View style={styles.vsLine} />
          <View style={styles.vsBadge}>
            <Text style={styles.vsText}>VS</Text>
          </View>
          <View style={styles.vsLine} />
        </View>

        {/* ── Analyze button ───────────────────────────────────────── */}
        <Pressable
          style={styles.analyzeButton}
          onPress={handleAnalyze}
          disabled={!canAnalyze}
        >
          <View
            style={[
              styles.analyzeButtonInner,
              !canAnalyze && styles.analyzeButtonDisabled,
            ]}
          >
            {analyzing ? (
              <>
                <ActivityIndicator
                  size="small"
                  color={canAnalyze ? "#000" : colors.mutedForeground}
                />
                <Text
                  style={[
                    styles.analyzeButtonText,
                    !canAnalyze && styles.analyzeButtonTextDisabled,
                  ]}
                >
                  {modelLive ? "RUNNING MODEL..." : "ANALYZING..."}
                </Text>
              </>
            ) : (
              <>
                <Feather
                  name="zap"
                  size={16}
                  color={canAnalyze ? "#000" : colors.mutedForeground}
                />
                <Text
                  style={[
                    styles.analyzeButtonText,
                    !canAnalyze && styles.analyzeButtonTextDisabled,
                  ]}
                >
                  RUN ANALYSIS
                </Text>
              </>
            )}
          </View>
        </Pressable>

        {/* ── Reset ────────────────────────────────────────────────── */}
        {(imageA || imageB || result) && (
          <Pressable onPress={handleReset} style={styles.resetButton}>
            <Feather name="refresh-cw" size={13} color={colors.mutedForeground} />
            <Text style={styles.resetText}>Clear & Reset</Text>
          </Pressable>
        )}

        {/* ── Result ───────────────────────────────────────────────── */}
        {result && (
          <ResultCard
            matchLabel={result.label}
            confidence={result.confidence}
            distance={result.distance}
          />
        )}

        {/* ── History ──────────────────────────────────────────────── */}
        <View>
          <Text style={styles.sectionTitle}>Recent Analyses</Text>
          {history.length === 0 ? (
            <View style={styles.emptyHistory}>
              <Text style={styles.emptyText}>No analyses yet</Text>
            </View>
          ) : (
            history.slice(0, 5).map((entry) => {
              const lColor = entry.label
                ? LABEL_COLORS[entry.label]
                : colors.mutedForeground;
              const lName = entry.label ? LABEL_NAMES[entry.label] : "Unknown";
              return (
                <View key={entry.id} style={styles.historyCard}>
                  <View>
                    <Text style={[styles.historyLabel, { color: lColor }]}>
                      {lName}
                    </Text>
                    <Text style={styles.historyTime}>
                      {new Date(entry.timestamp).toLocaleTimeString()}
                    </Text>
                  </View>
                  <Text style={[styles.historyConf, { color: lColor }]}>
                    {Math.round(entry.confidence)}%
                  </Text>
                </View>
              );
            })
          )}
        </View>
      </ScrollView>

      {/* ── Footer ──────────────────────────────────────────────────── */}
      <View style={styles.footer}>
        <Text style={styles.footerText}>ResNet50 · TensorFlow Lite · v2.0</Text>
        <Text style={[styles.footerText, { color: statusColor }]}>
          ● {statusLabel}
        </Text>
      </View>
    </View>
  );
}