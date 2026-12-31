/**
 * graphics-quality — Lightweight, zero-Three.js re-export of Solavis quality tiers & preferences.
 * Location: src/lib/graphics-quality.ts
 */
export {
  SOLAVIS_QUALITY_PREFERENCE_STORAGE_KEY,
  SOLAVIS_QUALITY_PROFILES,
  detectMobileDeviceSignals,
  detectPrefersReducedMotion,
  getSolavisQualityProfile,
  isMobileOrLowMemoryDevice,
  readSolavisQualityPreference,
  resolveSolavisQualityTier,
  writeSolavisQualityPreference,
  type MobileDeviceSignals,
  type SolavisQualityPreference,
  type SolavisQualityProfile,
  type SolavisQualityTier,
} from '../infrastructure/solavis-engine';
