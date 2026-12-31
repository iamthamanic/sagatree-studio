/**
 * shared/ui — fachlich neutrale UI-Primitives und Präsentationsbausteine.
 * Location: src/shared/ui/index.ts
 */
export * from './button';
export * from './badge';
export * from './card';
export * from './input';
export * from './label';
export * from './select';
export * from './tabs';
export * from './tooltip';
export * from './AttributeD20Icon';
export * from './AttributeDerivedConnector';
export * from './icons/SagaTreeIcons';
export * from './icons/AbilityIcon';
export * from './icons/SpeciesTraitIcons';
export { QrCodeSvg, type QrCodeSvgProps } from './QrCodeSvg';
export { encodeQrMatrix, type QrMatrix } from './qr-encoder';
export { ImageWithFallback } from './figma/ImageWithFallback';
export { ImageLightboxDialog } from './ImageLightboxDialog';
export type { ImageLightboxDialogProps } from './ImageLightboxDialog';
export { useImageLightbox } from './useImageLightbox';
export type {
  ImageLightboxTarget,
  UseImageLightboxResult,
} from './useImageLightbox';
export * from './adaptive';
export {
  InDomColorPicker,
  AIBERTO_COLOR_PRESETS,
  hexToHsv,
  hsvToHex,
  isValidHex,
  normalizeHexColor,
} from './in-dom-color-picker';
export type { HsvColor, InDomColorPickerProps } from './in-dom-color-picker';
