import { Feather, MaterialCommunityIcons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import * as ImagePickerLib from "expo-image-picker";
import React from "react";
import {
  ActivityIndicator,
  Image,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useColors } from "@/hooks/useColors";
import { CropEditor } from "@/components/CropEditor";

interface SubjectCardProps {
  label: string;
  accentColor: string;
  imageUri: string | null;
  onImageSelected: (uri: string) => void;
}

export function SubjectCard({
  label,
  accentColor,
  imageUri,
  onImageSelected,
}: SubjectCardProps) {
  const colors = useColors();
  const [loading, setLoading] = React.useState(false);
  const [pendingUri, setPendingUri] = React.useState<string | null>(null);
  const [pendingDims, setPendingDims] = React.useState<{ w: number; h: number } | null>(null);
  const [cropVisible, setCropVisible] = React.useState(false);

  async function pickImage() {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (Platform.OS !== "web") {
      const { status } = await ImagePickerLib.requestMediaLibraryPermissionsAsync();
      if (status !== "granted") return;
    }
    setLoading(true);
    try {
      const result = await ImagePickerLib.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsEditing: false, // we handle cropping ourselves
        quality: 1.0,
      });
      if (!result.canceled && result.assets[0]) {
        const asset = result.assets[0];
        setPendingUri(asset.uri);
        setPendingDims({ w: asset.width, h: asset.height });
        setCropVisible(true);
      }
    } finally {
      setLoading(false);
    }
  }

  function openCropEditor() {
    if (!imageUri) return;
    // Re-open crop on the already-selected image
    setPendingUri(imageUri);
    // Use a square guess since we may not have the original dims anymore
    setPendingDims({ w: 1024, h: 1024 });
    setCropVisible(true);
  }

  function handleCropConfirm(uri: string) {
    setCropVisible(false);
    setPendingUri(null);
    setPendingDims(null);
    onImageSelected(uri);
  }

  function handleCropCancel() {
    setCropVisible(false);
    setPendingUri(null);
    setPendingDims(null);
  }

  const styles = StyleSheet.create({
    card: {
      backgroundColor: colors.card,
      borderRadius: colors.radius,
      padding: 14,
      borderWidth: 1,
      borderColor: colors.border,
    },
    labelRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      marginBottom: 12,
    },
    dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: accentColor },
    labelText: {
      fontSize: 10,
      fontWeight: "700" as const,
      letterSpacing: 2,
      textTransform: "uppercase" as const,
      color: accentColor,
      fontFamily: "Inter_700Bold",
    },
    photoArea: {
      width: "100%",
      aspectRatio: 1,
      borderRadius: colors.radius - 2,
      overflow: "hidden",
      marginBottom: 10,
    },
    placeholder: {
      flex: 1,
      alignItems: "center",
      justifyContent: "center",
      gap: 6,
      borderWidth: 1.5,
      borderStyle: "dashed" as const,
      borderColor: accentColor + "50",
      backgroundColor: accentColor + "08",
      borderRadius: colors.radius - 2,
    },
    placeholderText: {
      fontSize: 11,
      color: accentColor + "99",
      fontFamily: "Inter_500Medium",
    },
    image: { width: "100%", height: "100%" },
    changeOverlay: {
      position: "absolute" as const,
      bottom: 0,
      left: 0,
      right: 0,
      height: 36,
      backgroundColor: "rgba(0,0,0,0.55)",
      alignItems: "center",
      justifyContent: "center",
    },
    buttonRow: { flexDirection: "row", gap: 8 },
    button: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 6,
      paddingVertical: 10,
      borderRadius: colors.radius - 4,
      backgroundColor: accentColor + "18",
      borderWidth: 1,
      borderColor: accentColor + "40",
    },
    buttonText: {
      color: accentColor,
      fontSize: 11,
      fontWeight: "700" as const,
      letterSpacing: 0.5,
      fontFamily: "Inter_700Bold",
    },
    cropBtn: {
      backgroundColor: "transparent",
      borderColor: colors.border,
      paddingHorizontal: 10,
      flex: 0,
    },
    cropBtnText: { color: colors.mutedForeground },
  });

  return (
    <View style={styles.card}>
      <View style={styles.labelRow}>
        <View style={styles.dot} />
        <Text style={styles.labelText}>{label}</Text>
      </View>

      {/* Photo area */}
      <Pressable onPress={pickImage} style={styles.photoArea}>
        {loading ? (
          <View style={styles.placeholder}>
            <ActivityIndicator color={accentColor} />
          </View>
        ) : imageUri ? (
          <>
            <Image source={{ uri: imageUri }} style={styles.image} resizeMode="cover" />
            <View style={styles.changeOverlay}>
              <Feather name="refresh-cw" size={14} color="#fff" />
            </View>
          </>
        ) : (
          <View style={styles.placeholder}>
            <MaterialCommunityIcons
              name="face-recognition"
              size={36}
              color={accentColor + "80"}
            />
            <Text style={styles.placeholderText}>Tap to add</Text>
          </View>
        )}
      </Pressable>

      {/* Buttons */}
      <View style={styles.buttonRow}>
        <Pressable
          onPress={pickImage}
          style={({ pressed }) => [styles.button, { opacity: pressed ? 0.7 : 1 }]}
        >
          <Feather name="upload" size={13} color={accentColor} />
          {/* <Text style={styles.buttonText}>Choose Photo</Text> */}
        </Pressable>

        {imageUri && (
          <Pressable
            onPress={openCropEditor}
            style={({ pressed }) => [
              styles.button,
              styles.cropBtn,
              { opacity: pressed ? 0.7 : 1 },
            ]}
          >
            <Feather name="crop" size={13} color={colors.mutedForeground} />
          </Pressable>
        )}
      </View>

      {/* Crop editor modal */}
      {pendingUri && pendingDims && (
        <CropEditor
          visible={cropVisible}
          imageUri={pendingUri}
          imageWidth={pendingDims.w}
          imageHeight={pendingDims.h}
          onConfirm={handleCropConfirm}
          onCancel={handleCropCancel}
        />
      )}
    </View>
  );
}
