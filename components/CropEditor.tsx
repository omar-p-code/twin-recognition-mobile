/**
 * CropEditor — full-screen modal crop editor for face photos.
 *
 * - Square editor area, image letterboxed (contain)
 * - Draggable + resizable 1:1 crop box with corner handles
 * - Default crop is auto-positioned to the upper-center face region
 * - "Auto zoom & crop" button re‑applies that smart positioning
 * - Applies the crop via expo-image-manipulator on confirm
 * - Fixed: button text overflow, recrop not executing
 */

import { Feather } from "@expo/vector-icons";
import * as ImageManipulator from "expo-image-manipulator";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Dimensions,
  Image,
  Modal,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useColors } from "@/hooks/useColors";

const SCREEN_W = Dimensions.get("window").width;
const EDITOR_SIZE = Math.min(SCREEN_W - 32, 380);
const HANDLE_SIZE = 28;
const MIN_CROP = 80;

interface CropBox { x: number; y: number; size: number }

interface DisplayInfo {
  dW: number; dH: number; oX: number; oY: number;
}

function computeDisplay(imgW: number, imgH: number): DisplayInfo {
  const scale = Math.min(EDITOR_SIZE / imgW, EDITOR_SIZE / imgH);
  const dW = imgW * scale;
  const dH = imgH * scale;
  return { dW, dH, oX: (EDITOR_SIZE - dW) / 2, oY: (EDITOR_SIZE - dH) / 2 };
}

/** Auto-position crop to upper‑centre – where a face typically lives */
function autoCrop(dW: number, dH: number): CropBox {
  const size = Math.min(dW, dH) * 0.78;
  const safeSize = Math.min(size, dW, dH);
  const x = (dW - safeSize) / 2;
  // bias upward: start at 8% of displayed image height, but stay inside bounds
  const y = Math.min(dH - safeSize, Math.max(0, dH * 0.08));
  return { x, y, size: safeSize };
}

function clampBox(box: CropBox, dW: number, dH: number): CropBox {
  const size = Math.max(MIN_CROP, Math.min(box.size, dW, dH));
  const x = Math.max(0, Math.min(box.x, dW - size));
  const y = Math.max(0, Math.min(box.y, dH - size));
  return { x, y, size };
}

interface CropEditorProps {
  visible: boolean;
  imageUri: string;
  imageWidth: number;
  imageHeight: number;
  onConfirm: (uri: string) => void;
  onCancel: () => void;
}

export function CropEditor({
  visible,
  imageUri,
  imageWidth,
  imageHeight,
  onConfirm,
  onCancel,
}: CropEditorProps) {
  const colors = useColors();
  const display = useMemo(
    () => computeDisplay(imageWidth, imageHeight),
    [imageWidth, imageHeight]
  );

  const [crop, setCrop] = useState<CropBox>(() => autoCrop(display.dW, display.dH));
  const [applying, setApplying] = useState(false);
  const cropRef = useRef<CropBox>(crop);

  // Sync ref with state for use inside PanResponder callbacks
  useEffect(() => { cropRef.current = crop; }, [crop]);

  // Reset crop when a new image is opened OR the image changes (fixes recrop bug)
  useEffect(() => {
    if (visible) {
      const initial = autoCrop(display.dW, display.dH);
      setCrop(initial);
      cropRef.current = initial;
    }
  }, [visible, display, imageUri]); // imageUri ensures reset when re‑crop

  // ── Gesture factories ───────────────────────────────────────────────────

  /** Box drag — move the whole crop rectangle */
  const boxPan = useMemo(() => {
    const start = { x: 0, y: 0 };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        start.x = cropRef.current.x;
        start.y = cropRef.current.y;
      },
      onPanResponderMove: (_, g) => {
        const next = clampBox(
          { ...cropRef.current, x: start.x + g.dx, y: start.y + g.dy },
          display.dW, display.dH
        );
        cropRef.current = next;
        setCrop(next);
      },
    });
  }, [display]);

  /** Corner handle drag — resizes the crop box */
  const makeCorner = useCallback(
    (corner: "tl" | "tr" | "bl" | "br") => {
      const start = { x: 0, y: 0, size: 0 };
      return PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onPanResponderGrant: () => {
          start.x = cropRef.current.x;
          start.y = cropRef.current.y;
          start.size = cropRef.current.size;
        },
        onPanResponderMove: (_, g) => {
          let { x, y, size } = start;

          if (corner === "tl") {
            const delta = Math.min(g.dx, g.dy);
            x = x + delta;
            y = y + delta;
            size = size - delta;
          } else if (corner === "tr") {
            const delta = Math.max(g.dx, -g.dy);
            size = size + delta;
            y = y - delta;
          } else if (corner === "bl") {
            const delta = Math.max(-g.dx, g.dy);
            size = size + delta;
            x = x - delta;
          } else {
            const delta = Math.max(g.dx, g.dy);
            size = size + delta;
          }

          const next = clampBox({ x, y, size }, display.dW, display.dH);
          cropRef.current = next;
          setCrop(next);
        },
      });
    },
    [display]
  );

  const cornerTL = useMemo(() => makeCorner("tl"), [makeCorner]);
  const cornerTR = useMemo(() => makeCorner("tr"), [makeCorner]);
  const cornerBL = useMemo(() => makeCorner("bl"), [makeCorner]);
  const cornerBR = useMemo(() => makeCorner("br"), [makeCorner]);

  // ── Apply crop with safe coordinate conversion (FIXED) ─────────────────

  async function applyCrop() {
    setApplying(true);
    try {
      const { x, y, size } = cropRef.current;
      const { dW, dH } = display;

      // Convert display coords → original image coords
      let originX = (x / dW) * imageWidth;
      let originY = (y / dH) * imageHeight;
      let width = (size / dW) * imageWidth;
      let height = (size / dH) * imageHeight;

      // Clamp to valid range
      originX = Math.max(0, Math.min(originX, imageWidth - 1));
      originY = Math.max(0, Math.min(originY, imageHeight - 1));
      width = Math.min(width, imageWidth - originX);
      height = Math.min(height, imageHeight - originY);

      const cropRect = {
        originX: Math.round(originX),
        originY: Math.round(originY),
        width: Math.max(1, Math.round(width)),   // never zero
        height: Math.max(1, Math.round(height)),
      };

      // Safety check
      if (cropRect.width <= 0 || cropRect.height <= 0) {
        console.warn("Invalid crop dimensions, aborting");
        return;
      }

      const result = await ImageManipulator.manipulateAsync(
        imageUri,
        [{ crop: cropRect }],
        { compress: 0.92, format: ImageManipulator.SaveFormat.JPEG }
      );
      onConfirm(result.uri);
    } catch (error) {
      console.error("Crop failed:", error);
    } finally {
      setApplying(false);
    }
  }

  // Auto‑resize crop (smart upper‑centre)
  function autoResizeCrop() {
    const initial = autoCrop(display.dW, display.dH);
    setCrop(initial);
    cropRef.current = initial;
  }

  // ── Derived layout ──────────────────────────────────────────────────────

  const { oX, oY } = display;
  const boxLeft = oX + crop.x;
  const boxTop = oY + crop.y;

  // ── Styles (fixed button text overflow) ─────────────────────────────────

  const s = StyleSheet.create({
    overlay: {
      flex: 1,
      backgroundColor: "rgba(0,0,0,0.92)",
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: 16,
    },
    title: {
      color: colors.foreground,
      fontFamily: "Inter_600SemiBold",
      fontSize: 15,
      marginBottom: 16,
      letterSpacing: 0.5,
    },
    hint: {
      color: colors.mutedForeground,
      fontFamily: "Inter_400Regular",
      fontSize: 11,
      marginBottom: 12,
      letterSpacing: 0.3,
      textAlign: "center",
    },
    editorContainer: {
      width: EDITOR_SIZE,
      height: EDITOR_SIZE,
      position: "relative",
      borderRadius: 8,
      overflow: "hidden",
    },
    image: {
      position: "absolute",
      left: oX,
      top: oY,
      width: display.dW,
      height: display.dH,
    },
    shadeTB: {
      position: "absolute",
      left: 0,
      right: 0,
      backgroundColor: "rgba(0,0,0,0.6)",
    },
    shadeLR: {
      position: "absolute",
      backgroundColor: "rgba(0,0,0,0.6)",
    },
    cropBorder: {
      position: "absolute",
      borderWidth: 1.5,
      borderColor: "#fff",
      borderRadius: 2,
    },
    gridLine: {
      position: "absolute",
      backgroundColor: "rgba(255,255,255,0.18)",
    },
    handle: {
      position: "absolute",
      width: HANDLE_SIZE,
      height: HANDLE_SIZE,
      backgroundColor: "transparent",
      alignItems: "center",
      justifyContent: "center",
    },
    handleDot: {
      width: 14,
      height: 14,
      borderRadius: 7,
      backgroundColor: "#fff",
      borderWidth: 2,
      borderColor: colors.primary,
    },
    dragArea: {
      position: "absolute",
    },
    row: {
      flexDirection: "row",
      gap: 12,
      marginTop: 20,
      width: "100%",
      maxWidth: EDITOR_SIZE,
      paddingHorizontal: 8,
    },
    btn: {
      flex: 1,
      paddingVertical: 13,
      borderRadius: 10,
      alignItems: "center",
      justifyContent: "center",
      flexDirection: "row",
      gap: 6,
      minWidth: 100,
    },
    btnConfirm: { backgroundColor: colors.primary },
    btnCancel: {
      backgroundColor: "transparent",
      borderWidth: 1,
      borderColor: colors.border,
    },
    btnText: {
      fontFamily: "Inter_700Bold",
      fontSize: 13,
      letterSpacing: 0.5,
      flexShrink: 1,           // ← prevents text overflow
      textAlign: "center",
    },
    btnTextConfirm: { color: "#000" },
    btnTextCancel: { color: colors.mutedForeground },
    resetBtn: {
      marginTop: 12,
      paddingVertical: 8,
      alignItems: "center",
    },
    resetText: {
      color: colors.mutedForeground,
      fontFamily: "Inter_500Medium",
      fontSize: 12,
      textDecorationLine: "underline",
    },
    doubleRow: {
      flexDirection: "row",
      justifyContent: "center",
      gap: 24,
      marginTop: 8,
    },
  });

  // ── Render UI ──────────────────────────────────────────────────────────

  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent>
      <View style={s.overlay}>
        <Text style={s.title}>Crop to Face</Text>
        <Text style={s.hint}>
          Drag the box · Pull corners to resize · Auto zoom & crop
        </Text>

        {/* Editor area */}
        <View style={s.editorContainer}>
          <Image source={{ uri: imageUri }} style={s.image} resizeMode="stretch" />

          {/* Dark overlays */}
          <View style={[s.shadeTB, { top: 0, height: boxTop }]} pointerEvents="none" />
          <View
            style={[s.shadeTB, { top: boxTop + crop.size, bottom: 0 }]}
            pointerEvents="none"
          />
          <View
            style={[
              s.shadeLR,
              { top: boxTop, height: crop.size, left: 0, width: boxLeft },
            ]}
            pointerEvents="none"
          />
          <View
            style={[
              s.shadeLR,
              {
                top: boxTop,
                height: crop.size,
                left: boxLeft + crop.size,
                right: 0,
              },
            ]}
            pointerEvents="none"
          />

          {/* Rule‑of‑thirds grid */}
          {[1, 2].map((n) => (
            <React.Fragment key={n}>
              <View
                style={[
                  s.gridLine,
                  {
                    left: boxLeft + (crop.size / 3) * n,
                    top: boxTop,
                    width: 1,
                    height: crop.size,
                  },
                ]}
                pointerEvents="none"
              />
              <View
                style={[
                  s.gridLine,
                  {
                    left: boxLeft,
                    top: boxTop + (crop.size / 3) * n,
                    width: crop.size,
                    height: 1,
                  },
                ]}
                pointerEvents="none"
              />
            </React.Fragment>
          ))}

          {/* Crop border */}
          <View
            style={[
              s.cropBorder,
              {
                left: boxLeft,
                top: boxTop,
                width: crop.size,
                height: crop.size,
              },
            ]}
            pointerEvents="none"
          />

          {/* Drag area (centre of box) */}
          <View
            {...boxPan.panHandlers}
            style={[
              s.dragArea,
              {
                left: boxLeft + HANDLE_SIZE / 2,
                top: boxTop + HANDLE_SIZE / 2,
                width: crop.size - HANDLE_SIZE,
                height: crop.size - HANDLE_SIZE,
              },
            ]}
          />

          {/* Corner handles */}
          <View
            {...cornerTL.panHandlers}
            style={[s.handle, { left: boxLeft - HANDLE_SIZE / 2, top: boxTop - HANDLE_SIZE / 2 }]}
          >
            <View style={s.handleDot} />
          </View>
          <View
            {...cornerTR.panHandlers}
            style={[s.handle, { left: boxLeft + crop.size - HANDLE_SIZE / 2, top: boxTop - HANDLE_SIZE / 2 }]}
          >
            <View style={s.handleDot} />
          </View>
          <View
            {...cornerBL.panHandlers}
            style={[s.handle, { left: boxLeft - HANDLE_SIZE / 2, top: boxTop + crop.size - HANDLE_SIZE / 2 }]}
          >
            <View style={s.handleDot} />
          </View>
          <View
            {...cornerBR.panHandlers}
            style={[s.handle, { left: boxLeft + crop.size - HANDLE_SIZE / 2, top: boxTop + crop.size - HANDLE_SIZE / 2 }]}
          >
            <View style={s.handleDot} />
          </View>
        </View>

        {/* Buttons row */}
        <View style={s.row}>
          <Pressable
            style={[s.btn, s.btnCancel]}
            onPress={onCancel}
            disabled={applying}
          >
            <Feather name="x" size={14} color={colors.mutedForeground} />
            <Text style={[s.btnText, s.btnTextCancel]}>Cancel</Text>
          </Pressable>
          <Pressable
            style={[s.btn, s.btnConfirm]}
            onPress={applyCrop}
            disabled={applying}
          >
            {applying ? (
              <ActivityIndicator size="small" color="#000" />
            ) : (
              <Feather name="crop" size={14} color="#000" />
            )}
            <Text style={[s.btnText, s.btnTextConfirm]}>
              {applying ? "Applying…" : "Apply Crop"}
            </Text>
          </Pressable>
        </View>

        {/* Auto zoom & crop button */}
        <View style={s.doubleRow}>
          <Pressable style={s.resetBtn} onPress={autoResizeCrop} disabled={applying}>
            <Text style={s.resetText}>⟳ Auto zoom & crop</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}