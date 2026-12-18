# IDLEB GAMS — Native Flutter App (Android & iOS)

تطبيق أصلي (Native Flutter) لمنصة **IDLEB GAMS** لشحن الألعاب والتطبيقات والبطاقات الرقمية، متصل مباشرة بواجهة البرمجة الخلفية (`/api/*`) بدون WebView.

## المتطلبات المحلية
- Flutter SDK `>= 3.24` (مع Dart `>= 3.3`)
- Android Studio / Xcode لبيئة البناء المحلية

## التشغيل والربط مع الخادم
```bash
cd flutter_app
flutter pub get

# محاكي أندرويد (الاتصال بـ localhost على الجهاز المضيف)
flutter run --dart-define=API_BASE_URL=http://10.0.2.2:3000

# محاكي iOS أو ربط الإنتاج
flutter run --dart-define=API_BASE_URL=https://your-production-domain.com
```

## بناء نسخة الإنتاج
- Android APK / App Bundle:
  ```bash
  flutter build apk --release --dart-define=API_BASE_URL=https://your-production-domain.com
  flutter build appbundle --release --dart-define=API_BASE_URL=https://your-production-domain.com
  ```
- iOS IPA (على macOS):
  ```bash
  flutter build ipa --release --dart-define=API_BASE_URL=https://your-production-domain.com
  ```
