import 'package:flutter/material.dart';
import '../core/theme.dart';
import '../models/models.dart';
import '../providers/app_state.dart';

class NotificationsScreen extends StatefulWidget {
  final AppState appState;

  const NotificationsScreen({super.key, required this.appState});

  @override
  State<NotificationsScreen> createState() => _NotificationsScreenState();
}

class _NotificationsScreenState extends State<NotificationsScreen> {
  List<AppNotification> _items = [];
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    try {
      final res = await widget.appState.api.getJson('/api/notifications');
      _items = (res['notifications'] as List? ?? [])
          .whereType<Map<String, dynamic>>()
          .map(AppNotification.fromJson)
          .toList();
    } catch (_) {}
    if (mounted) setState(() => _loading = false);
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) {
      return const Center(child: CircularProgressIndicator(color: LuxuryColors.gold));
    }
    if (_items.isEmpty) {
      return const Center(
        child: Text('لا توجد إشعارات حالياً',
            style: TextStyle(color: LuxuryColors.textSecondary)),
      );
    }
    return RefreshIndicator(
      color: LuxuryColors.gold,
      onRefresh: _load,
      child: ListView.builder(
        padding: const EdgeInsets.all(16),
        itemCount: _items.length,
        itemBuilder: (context, idx) {
          final n = _items[idx];
          return Card(
            margin: const EdgeInsets.only(bottom: 10),
            color: n.isRead ? LuxuryColors.bgSecondary : LuxuryColors.burgundyDeep.withOpacity(0.35),
            child: ListTile(
              title: Text(n.title, style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w700)),
              subtitle: Padding(
                padding: const EdgeInsets.only(top: 4),
                child: Text(n.message, style: const TextStyle(fontSize: 12, color: LuxuryColors.textSecondary)),
              ),
              onTap: () async {
                if (!n.isRead) {
                  await widget.appState.api.postJson('/api/notifications/${n.id}/read');
                  await _load();
                  await widget.appState.loadSession();
                }
              },
            ),
          );
        },
      ),
    );
  }
}
