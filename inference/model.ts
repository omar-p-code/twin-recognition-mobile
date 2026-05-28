/**
 * Server‑side inference — Twin Recognition.
 * Uses a remote FastAPI server exposed via localtunnel.
 *
 * API is identical to the original model.ts so no other files need to change.
 */

import { Platform } from "react-native";

// ── Server configuration ──────────────────────────────────────────────────
// This is your permanent localtunnel URL (set once, never changes)
// const SERVER_URL = "https://twin-recognition.loca.lt";
const SERVER_URL = "https://web-production-5a47e.up.railway.app";

// Header that tells localtunnel to skip the “click to continue” page
const TUNNEL_BYPASS_HEADER = { "Bypass-Tunnel-Reminder": "true" };

// ── Constants ─────────────────────────────────────────────────────────────
const TAG = "[TwinModel]";

// ── Runtime state ──────────────────────────────────────────────────────────
let modelReady = false;
let loadError: string | null = null;

// ── Helper: Load thresholds (kept for compatibility) ──
async function loadThresholds(): Promise<void> {
   try {
      const thresh = require("../assets/model/thresholds.json");
      console.log(TAG, `📊 thresholds loaded (not used on server)`);
   } catch (e: any) {
      console.warn(TAG, "⚠️ thresholds.json missing (not needed for server)");
   }
}

// ─────────────────────────────────────────────────────────────────────────────
// Model loading – just checks server health
// ─────────────────────────────────────────────────────────────────────────────

export async function loadModel(): Promise<boolean> {
   if (modelReady) {
      console.log(TAG, "✅ Server already ready");
      return true;
   }

   // if (Platform.OS === "web") {
   //    loadError = "Server inference is not supported on web.";
   //    console.error(TAG, loadError);
   //    return false;
   // }

   console.log(TAG, "🚀 Checking server connection...");
   await loadThresholds();   // harmless

   try {
      const response = await fetch(`${SERVER_URL}/health`, {
         method: "GET",
         headers: TUNNEL_BYPASS_HEADER,   // ← bypass shield
      });
      if (!response.ok) throw new Error(`Server returned ${response.status}`);
      modelReady = true;
      loadError = null;
      console.log(TAG, "✅ Server is online and ready");
      return true;
   } catch (e: any) {
      loadError = `Server not reachable: ${e?.message}`;
      console.error(TAG, "❌", loadError);
      return false;
   }
}

export const isModelReady = () => modelReady;
export const getModelError = () => loadError;

// ─────────────────────────────────────────────────────────────────────────────
// Inference API – sends two images to the server
// ─────────────────────────────────────────────────────────────────────────────

export type InferenceResult = {
   label: "same_person" | "twins" | "different";
   confidence: number;
   distance: number;
};


export async function compareImages(
   uriA: string,
   uriB: string
): Promise<InferenceResult> {
   if (!modelReady) {
      throw new Error("Model not loaded. Call loadModel() first.");
   }

   console.log(TAG, "🔍 Starting server comparison...");

   // Build form data with both images
   const formData = new FormData();
   formData.append("img1", {
      uri: uriA,
      type: "image/jpeg",
      name: "image1.jpg",
   } as any);
   formData.append("img2", {
      uri: uriB,
      type: "image/jpeg",
      name: "image2.jpg",
   } as any);

   try {
      const response = await fetch(`${SERVER_URL}/compare`, {
         method: "POST",
         body: formData,
         headers: {
            "Content-Type": "multipart/form-data",
            ...TUNNEL_BYPASS_HEADER,   // ← bypass shield here too
         },
      });

      if (!response.ok) {
         const errText = await response.text();
         throw new Error(`Server error ${response.status}: ${errText}`);
      }

      const result: InferenceResult = await response.json();
      console.log(
         TAG,
         `🎯 Result: ${result.label}, confidence: ${result.confidence.toFixed(1)}%, distance: ${result.distance.toFixed(4)}`
      );
      return result;
   } catch (err: any) {
      console.error(TAG, "❌ Server inference failed:", err);
      throw new Error("Server inference error");
   }
}