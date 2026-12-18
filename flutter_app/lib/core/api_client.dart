import 'dart:convert';
import 'dart:io';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';

class ApiException implements Exception {
  final String message;
  final int statusCode;
  ApiException(this.message, this.statusCode);

  @override
  String toString() => message;
}

class ApiClient {
  static const String baseUrl = String.fromEnvironment(
    'API_BASE_URL',
    defaultValue: 'http://10.0.2.2:3000',
  );

  static const String _tokenKey = 'idleb_gams_token';
  String? _token;

  Future<void> loadToken() async {
    final prefs = await SharedPreferences.getInstance();
    _token = prefs.getString(_tokenKey);
  }

  Future<void> setToken(String? token) async {
    _token = token;
    final prefs = await SharedPreferences.getInstance();
    if (token == null || token.isEmpty) {
      await prefs.remove(_tokenKey);
    } else {
      await prefs.setString(_tokenKey, token);
    }
  }

  String? get token => _token;

  String resolveUrl(String pathOrUrl) {
    if (pathOrUrl.isEmpty) return '';
    if (pathOrUrl.startsWith('http://') || pathOrUrl.startsWith('https://')) {
      return pathOrUrl;
    }
    return '$baseUrl${pathOrUrl.startsWith('/') ? '' : '/'}$pathOrUrl';
  }

  Map<String, String> _headers({bool jsonBody = true}) {
    final h = <String, String>{
      'X-Requested-With': 'IDLEB-GAMS-SPA',
    };
    if (jsonBody) h['Content-Type'] = 'application/json';
    if (_token != null && _token!.isNotEmpty) {
      h['Authorization'] = 'Bearer $_token';
    }
    return h;
  }

  Future<Map<String, dynamic>> getJson(String path) async {
    final res = await http.get(Uri.parse(resolveUrl(path)), headers: _headers(jsonBody: false));
    return _decode(res);
  }

  Future<Map<String, dynamic>> postJson(String path, [Map<String, dynamic>? body]) async {
    final res = await http.post(
      Uri.parse(resolveUrl(path)),
      headers: _headers(),
      body: body != null ? jsonEncode(body) : null,
    );
    return _decode(res);
  }

  Future<Map<String, dynamic>> putJson(String path, Map<String, dynamic> body) async {
    final res = await http.put(
      Uri.parse(resolveUrl(path)),
      headers: _headers(),
      body: jsonEncode(body),
    );
    return _decode(res);
  }

  Future<Map<String, dynamic>> deleteJson(String path) async {
    final res = await http.delete(
      Uri.parse(resolveUrl(path)),
      headers: _headers(jsonBody: false),
    );
    return _decode(res);
  }

  Future<Map<String, dynamic>> postMultipart({
    required String path,
    required File file,
    required String fileField,
    Map<String, String> fields = const {},
  }) async {
    final req = http.MultipartRequest('POST', Uri.parse(resolveUrl(path)));
    req.headers.addAll(_headers(jsonBody: false));
    req.fields.addAll(fields);
    req.files.add(await http.MultipartFile.fromPath(fileField, file.path));

    final streamed = await req.send();
    final res = await http.Response.fromStream(streamed);
    return _decode(res);
  }

  Map<String, dynamic> _decode(http.Response res) {
    Map<String, dynamic> parsed = {};
    try {
      final raw = jsonDecode(utf8.decode(res.bodyBytes));
      if (raw is Map<String, dynamic>) parsed = raw;
    } catch (_) {}

    if (res.statusCode >= 400) {
      final err = parsed['error']?.toString() ?? 'حدث خطأ في الاتصال (${res.statusCode})';
      throw ApiException(err, res.statusCode);
    }
    return parsed;
  }
}
