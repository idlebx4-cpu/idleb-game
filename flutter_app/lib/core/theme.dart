import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';

class LuxuryColors {
  static const Color bgCanvas = Color(0xFF0B0B0D);
  static const Color bgSecondary = Color(0xFF141417);
  static const Color bgElevated = Color(0xFF1A1A1E);
  static const Color burgundyDeep = Color(0xFF35101B);
  static const Color burgundyPrimary = Color(0xFF571729);
  static const Color gold = Color(0xFFC5A46D);
  static const Color textPrimary = Color(0xFFF3F1EF);
  static const Color textSecondary = Color(0xFF9A989E);
  static const Color hairline = Color(0x14FFFFFF);
  static const Color emerald = Color(0xFF34D399);
  static const Color rose = Color(0xFFFB7185);
}

ThemeData buildLuxuryTheme() {
  final baseText = GoogleFonts.ibmPlexSansArabicTextTheme(
    ThemeData.dark().textTheme,
  ).apply(
    bodyColor: LuxuryColors.textPrimary,
    displayColor: LuxuryColors.textPrimary,
  );

  return ThemeData(
    useMaterial3: true,
    brightness: Brightness.dark,
    scaffoldBackgroundColor: LuxuryColors.bgCanvas,
    colorScheme: const ColorScheme.dark(
      primary: LuxuryColors.burgundyPrimary,
      secondary: LuxuryColors.gold,
      surface: LuxuryColors.bgSecondary,
      onPrimary: LuxuryColors.textPrimary,
      onSurface: LuxuryColors.textPrimary,
      error: LuxuryColors.rose,
    ),
    textTheme: baseText,
    appBarTheme: const AppBarTheme(
      backgroundColor: LuxuryColors.bgCanvas,
      foregroundColor: LuxuryColors.textPrimary,
      elevation: 0,
      scrolledUnderElevation: 0,
      centerTitle: true,
    ),
    cardTheme: CardThemeData(
      color: LuxuryColors.bgSecondary,
      elevation: 0,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(18),
        side: const BorderSide(color: LuxuryColors.hairline),
      ),
    ),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: LuxuryColors.bgCanvas,
      hintStyle: const TextStyle(color: LuxuryColors.textSecondary, fontSize: 13),
      contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 14),
      border: OutlineInputBorder(
        borderRadius: BorderRadius.circular(14),
        borderSide: const BorderSide(color: LuxuryColors.hairline),
      ),
      enabledBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(14),
        borderSide: const BorderSide(color: LuxuryColors.hairline),
      ),
      focusedBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(14),
        borderSide: const BorderSide(color: LuxuryColors.gold),
      ),
    ),
  );
}
