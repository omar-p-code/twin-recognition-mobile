import { Feather, MaterialCommunityIcons } from "@expo/vector-icons";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import React, { useEffect } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useColors } from "@/hooks/useColors";

export type MatchLabel = "same_person" | "twins" | "different" | null;

interface ResultCardProps {
  matchLabel: MatchLabel;
  confidence: number;
  distance: number;
}

const LABEL_CONFIG: Record<
  NonNullable<MatchLabel>,
  { icon: string; iconSet: "feather" | "mci"; title: string; color: string }
> = {
  same_person: {
    icon: "check-circle",
    iconSet: "feather",
    title: "Same Person",
    color: "#00ff9d",
  },
  twins: {
    icon: "face-recognition",
    iconSet: "mci",
    title: "Likely Twins",
    color: "#fbbf24",
  },
  different: {
    icon: "x-circle",
    iconSet: "feather",
    title: "Different People",
    color: "#ef4444",
  },
};

function ScoreBar({
  progress,
  color,
}: {
  progress: number;
  color: string;
}) {
  const width = useSharedValue(0);

  useEffect(() => {
    width.value = withTiming(progress, { duration: 800 });
  }, [progress]);

  const animStyle = useAnimatedStyle(() => ({
    width: `${width.value * 100}%`,
  }));

  return (
    <View style={barStyles.track}>
      <Animated.View style={[barStyles.fill, animStyle, { backgroundColor: color }]} />
    </View>
  );
}

const barStyles = StyleSheet.create({
  track: {
    height: 6,
    backgroundColor: "#1e2a3a",
    borderRadius: 3,
    overflow: "hidden",
  },
  fill: {
    height: "100%",
    borderRadius: 3,
  },
});

export function ResultCard({ matchLabel, confidence, distance }: ResultCardProps) {
  const colors = useColors();
  const scale = useSharedValue(0.9);
  const opacity = useSharedValue(0);

  useEffect(() => {
    if (matchLabel) {
      scale.value = withSpring(1, { damping: 12, stiffness: 160 });
      opacity.value = withTiming(1, { duration: 300 });
    }
  }, [matchLabel]);

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
    opacity: opacity.value,
  }));

  if (!matchLabel) return null;

  const cfg = LABEL_CONFIG[matchLabel];
  const clampedConfidence = Math.min(Math.max(confidence, 0), 100);

  const styles = StyleSheet.create({
    card: {
      backgroundColor: colors.card,
      borderRadius: colors.radius,
      padding: 18,
      borderWidth: 1,
      borderColor: cfg.color + "30",
    },
    headerRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginBottom: 16,
    },
    resultLeft: {
      flex: 1,
      gap: 4,
    },
    sectionLabel: {
      fontSize: 10,
      letterSpacing: 2,
      textTransform: "uppercase" as const,
      color: colors.mutedForeground,
      fontFamily: "Inter_500Medium",
    },
    resultTitle: {
      fontSize: 22,
      fontWeight: "800" as const,
      color: cfg.color,
      fontFamily: "Inter_700Bold",
    },
    confidenceBadge: {
      width: 70,
      height: 70,
      borderRadius: 35,
      backgroundColor: cfg.color + "15",
      borderWidth: 2,
      borderColor: cfg.color + "40",
      alignItems: "center",
      justifyContent: "center",
    },
    confNumber: {
      fontSize: 20,
      fontWeight: "900" as const,
      color: cfg.color,
      fontFamily: "Inter_700Bold",
    },
    confLabel: {
      fontSize: 9,
      color: cfg.color + "80",
      letterSpacing: 1,
      fontFamily: "Inter_500Medium",
    },
    scoreRow: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      marginBottom: 8,
    },
    scoreLabel: {
      fontSize: 11,
      color: colors.mutedForeground,
      fontFamily: "Inter_400Regular",
    },
    scoreValue: {
      fontSize: 11,
      fontWeight: "700" as const,
      color: cfg.color,
      fontFamily: "Inter_700Bold",
    },
    pillsRow: {
      flexDirection: "row",
      gap: 8,
      marginTop: 14,
    },
    pill: {
      flex: 1,
      paddingVertical: 10,
      borderRadius: 10,
      alignItems: "center",
      gap: 4,
    },
    pillLabel: {
      fontSize: 9,
      fontWeight: "700" as const,
      letterSpacing: 0.5,
      fontFamily: "Inter_700Bold",
    },
    distanceRow: {
      flexDirection: "row",
      justifyContent: "space-between",
      marginTop: 10,
      paddingTop: 10,
      borderTopWidth: 1,
      borderTopColor: colors.border,
    },
    distLabel: {
      fontSize: 11,
      color: colors.mutedForeground,
      fontFamily: "Inter_400Regular",
    },
    distValue: {
      fontSize: 11,
      fontWeight: "600" as const,
      color: colors.foreground,
      fontFamily: "Inter_600SemiBold",
    },
  });

  const pills: Array<{ key: MatchLabel; label: string }> = [
    { key: "same_person", label: "Same Person" },
    { key: "twins", label: "Twins" },
    { key: "different", label: "Different" },
  ];

  return (
    <Animated.View style={[styles.card, animStyle]}>
      <View style={styles.headerRow}>
        <View style={styles.resultLeft}>
          <Text style={styles.sectionLabel}>Analysis Result</Text>
          <Text style={styles.resultTitle}>{cfg.title}</Text>
        </View>
        <View style={styles.confidenceBadge}>
          <Text style={styles.confNumber}>{Math.round(clampedConfidence)}%</Text>
          <Text style={styles.confLabel}>CONF.</Text>
        </View>
      </View>

      <View style={styles.scoreRow}>
        <Text style={styles.scoreLabel}>Similarity Score</Text>
        <Text style={styles.scoreValue}>{clampedConfidence.toFixed(1)}%</Text>
      </View>
      <ScoreBar progress={clampedConfidence / 100} color={cfg.color} />

      <View style={styles.pillsRow}>
        {pills.map(({ key, label }) => {
          const isActive = matchLabel === key;
          const pillCfg = key ? LABEL_CONFIG[key] : null;
          const pillColor = pillCfg?.color ?? colors.mutedForeground;
          return (
            <View
              key={key}
              style={[
                styles.pill,
                {
                  backgroundColor: isActive ? pillColor + "18" : colors.muted,
                  borderWidth: 1,
                  borderColor: isActive ? pillColor + "50" : colors.border,
                },
              ]}
            >
              {pillCfg?.iconSet === "mci" ? (
                <MaterialCommunityIcons
                  name={pillCfg.icon as any}
                  size={16}
                  color={isActive ? pillColor : colors.mutedForeground}
                />
              ) : (
                <Feather
                  name={(pillCfg?.icon ?? "minus") as any}
                  size={14}
                  color={isActive ? pillColor : colors.mutedForeground}
                />
              )}
              <Text
                style={[
                  styles.pillLabel,
                  { color: isActive ? pillColor : colors.mutedForeground },
                ]}
              >
                {label}
              </Text>
            </View>
          );
        })}
      </View>

      <View style={styles.distanceRow}>
        <Text style={styles.distLabel}>Embedding distance</Text>
        <Text style={styles.distValue}>{distance.toFixed(4)}</Text>
      </View>
    </Animated.View>
  );
}
