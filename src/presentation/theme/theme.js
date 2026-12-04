/**
 * @file theme.js
 * @description Shared design tokens for BankStar PFM — crisp light canvas (#F5F6F8),
 *              elevated white cards (#FFFFFF), obsidian hero surfaces (#141619),
 *              and electric volt-lime primary accents (#C7F440).
 */

'use strict';

export const COLORS = Object.freeze({
  // Surfaces
  canvas: '#F5F6F8',
  surface: '#FFFFFF',
  surfaceMuted: '#F0F2F5',
  surfaceBorder: '#E5E7EB',
  surfaceBorderSubtle: '#ECEEF2',

  // Obsidian Hero Surfaces
  obsidian: '#141619',
  obsidianElevated: '#22252A',
  obsidianBorder: '#2D3138',
  obsidianRing: 'rgba(255, 255, 255, 0.05)',

  // Signature Volt-Lime Accent
  volt: '#C7F440',
  voltPressed: '#B5E42E',
  voltSoft: '#F1FCD4',
  voltText: '#141619',

  // Typography
  inkPrimary: '#141619',
  inkSecondary: '#6B7280',
  inkTertiary: '#9CA3AF',
  inkOnDark: '#FFFFFF',
  inkOnDarkMuted: '#9CA3AF',

  // Semantic Accents
  emerald: '#16A34A',
  emeraldSoft: '#DCFCE7',
  emeraldText: '#15803D',

  blue: '#2563EB',
  blueSoft: '#DBEAFE',
  blueText: '#1D4ED8',

  danger: '#DC2626',
  dangerSoft: '#FEE2E2',
  dangerBorder: '#FCA5A5',
  dangerText: '#B91C1C',

  warning: '#D97706',
  warningSoft: '#FEF3C7',
  warningBorder: '#FCD34D',
  warningText: '#92400E',
});

export const RADII = Object.freeze({
  sm: 10,
  md: 14,
  lg: 18,
  xl: 22,
  hero: 28,
  pill: 9999,
});

export const SHADOWS = Object.freeze({
  card: {
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 10,
    elevation: 2,
  },
  hero: {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.14,
    shadowRadius: 16,
    elevation: 6,
  },
  fab: {
    shadowColor: '#141619',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.2,
    shadowRadius: 12,
    elevation: 8,
  },
});

export default {
  COLORS,
  RADII,
  SHADOWS,
};
