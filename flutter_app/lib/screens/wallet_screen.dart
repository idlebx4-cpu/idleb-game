import 'dart:io';
import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:image_picker/image_picker.dart';
import '../core/theme.dart';
import '../models/models.dart';
import '../providers/app_state.dart';

class WalletScreen extends StatefulWidget {
  final AppState appState;
  final int initialTabIndex;

  const WalletScreen({
    super.key,
    required this.appState,
    this.initialTabIndex = 0,
  });

  @override
  State<WalletScreen> createState() => _WalletScreenState();
}

class _WalletScreenState extends State<WalletScreen> {
  double _balance = 0.0;
  PaymentMethodItem? _shamCash;
  List<WalletTopupItem> _topups = [];
  List<WalletTransactionItem> _txs = [];
  bool _loading = true;
  late int _tabIndex;

  final TextEditingController _amountCtrl = TextEditingController(text: '10');
  final TextEditingController _refCtrl = TextEditingController();
  File? _proofFile;
  bool _submitting = false;
  String _msg = '';

  @override
  void initState() {
    super.initState();
    _tabIndex = widget.initialTabIndex;
    _loadWallet();
  }

  Future<void> _loadWallet() async {
    setState(() => _loading = true);
    try {
      final res = await widget.appState.api.getJson('/api/wallet');
      _balance = (res['wallet_balance'] as num?)?.toDouble() ?? 0.0;
      if (res['shamCashMethod'] is Map<String, dynamic>) {
        _shamCash = PaymentMethodItem.fromJson(res['shamCashMethod']);
      }
      _topups = (res['topups'] as List? ?? [])
          .whereType<Map<String, dynamic>>()
          .map(WalletTopupItem.fromJson)
          .toList();
      _txs = (res['transactions'] as List? ?? [])
          .whereType<Map<String, dynamic>>()
          .map(WalletTransactionItem.fromJson)
          .toList();
    } catch (_) {}
    if (mounted) setState(() => _loading = false);
  }

  Future<void> _submitTopup() async {
    if (_proofFile == null) {
      setState(() => _msg = 'يرجى إرفاق صورة إيصال التحويل عبر شام كاش');
      return;
    }
    setState(() {
      _submitting = true;
      _msg = '';
    });
    try {
      await widget.appState.api.postMultipart(
        path: '/api/wallet/topup',
        file: _proofFile!,
        fileField: 'proof_image',
        fields: {
          'amount': _amountCtrl.text.trim(),
          'transfer_reference': _refCtrl.text.trim(),
        },
      );
      _proofFile = null;
      _refCtrl.clear();
      setState(() => _msg = 'تم إرسال طلب شحن الرصيد بنجاح وهو قيد المراجعة.');
      await _loadWallet();
      await widget.appState.loadSession();
    } catch (e) {
      setState(() => _msg = e.toString());
    } finally {
      setState(() => _submitting = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) {
      return const Center(child: CircularProgressIndicator(color: LuxuryColors.gold));
    }

    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Container(
          padding: const EdgeInsets.all(20),
          decoration: BoxDecoration(
            gradient: const LinearGradient(
              colors: [LuxuryColors.bgSecondary, LuxuryColors.burgundyDeep],
            ),
            borderRadius: BorderRadius.circular(18),
            border: Border.all(color: LuxuryColors.gold.withOpacity(0.35)),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text('رصيد المحفظة المتاح',
                  style: TextStyle(color: LuxuryColors.textSecondary, fontSize: 12)),
              const SizedBox(height: 6),
              Text(
                widget.appState.formatPrice(_balance),
                style: const TextStyle(
                  color: LuxuryColors.textPrimary,
                  fontSize: 28,
                  fontWeight: FontWeight.w800,
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 16),

        if (_shamCash != null)
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: LuxuryColors.bgSecondary,
              borderRadius: BorderRadius.circular(16),
              border: Border.all(color: LuxuryColors.hairline),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('الشحن عبر ${_shamCash!.name}',
                    style: const TextStyle(
                        color: LuxuryColors.gold, fontWeight: FontWeight.w700, fontSize: 14)),
                const SizedBox(height: 8),
                if (_shamCash!.qrImageUrl.isNotEmpty)
                  Center(
                    child: Container(
                      padding: const EdgeInsets.all(8),
                      decoration: BoxDecoration(
                        color: Colors.white,
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: CachedNetworkImage(
                        imageUrl: widget.appState.api.resolveUrl(_shamCash!.qrImageUrl),
                        width: 130,
                        height: 130,
                        fit: BoxFit.contain,
                      ),
                    ),
                  ),
                const SizedBox(height: 10),
                Text('صاحب الحساب: ${_shamCash!.accountHolder}',
                    style: const TextStyle(fontSize: 12.5)),
                Row(
                  children: [
                    Expanded(
                      child: Text('رقم الحساب: ${_shamCash!.accountNumber}',
                          style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w700)),
                    ),
                    IconButton(
                      onPressed: () {
                        Clipboard.setData(ClipboardData(text: _shamCash!.accountNumber));
                        ScaffoldMessenger.of(context)
                            .showSnackBar(const SnackBar(content: Text('تم نسخ رقم الحساب')));
                      },
                      icon: const Icon(Icons.copy, size: 18, color: LuxuryColors.gold),
                    ),
                  ],
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: _amountCtrl,
                  keyboardType: const TextInputType.numberWithOptions(decimal: true),
                  decoration: const InputDecoration(labelText: 'المبلغ المحوّل'),
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: _refCtrl,
                  decoration: const InputDecoration(labelText: 'رقم مرجع التحويل (اختياري)'),
                ),
                const SizedBox(height: 10),
                OutlinedButton.icon(
                  onPressed: () async {
                    final picked =
                        await ImagePicker().pickImage(source: ImageSource.gallery);
                    if (picked != null) setState(() => _proofFile = File(picked.path));
                  },
                  icon: const Icon(Icons.upload_file, color: LuxuryColors.gold),
                  label: Text(
                    _proofFile != null ? 'تم اختيار صورة الإيصال' : 'رفع صورة إيصال شام كاش',
                    style: const TextStyle(color: LuxuryColors.textPrimary),
                  ),
                ),
                if (_msg.isNotEmpty) ...[
                  const SizedBox(height: 8),
                  Text(_msg, style: const TextStyle(color: LuxuryColors.gold, fontSize: 12)),
                ],
                const SizedBox(height: 12),
                SizedBox(
                  width: double.infinity,
                  child: ElevatedButton(
                    style: ElevatedButton.styleFrom(
                      backgroundColor: LuxuryColors.burgundyPrimary,
                      foregroundColor: LuxuryColors.textPrimary,
                      padding: const EdgeInsets.symmetric(vertical: 13),
                    ),
                    onPressed: _submitting ? null : _submitTopup,
                    child: Text(_submitting ? 'جارٍ الإرسال...' : 'إرسال طلب الشحن'),
                  ),
                ),
              ],
            ),
          ),

        const SizedBox(height: 18),
        Row(
          children: [
            Expanded(
              child: ChoiceChip(
                label: const Center(child: Text('طلبات الشحن')),
                selected: _tabIndex == 0,
                selectedColor: LuxuryColors.burgundyPrimary,
                onSelected: (_) => setState(() => _tabIndex = 0),
              ),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: ChoiceChip(
                label: const Center(child: Text('سجل المعاملات')),
                selected: _tabIndex == 1,
                selectedColor: LuxuryColors.burgundyPrimary,
                onSelected: (_) => setState(() => _tabIndex = 1),
              ),
            ),
          ],
        ),
        const SizedBox(height: 12),

        if (_tabIndex == 0)
          ..._topups.map(
            (t) => Card(
              margin: const EdgeInsets.only(bottom: 8),
              child: ListTile(
                title: Text(t.topupNumber, style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w700)),
                subtitle: Text('${t.createdAt} · ${t.status}', style: const TextStyle(fontSize: 11.5)),
                trailing: Text(widget.appState.formatPrice(t.amount),
                    style: const TextStyle(color: LuxuryColors.gold, fontWeight: FontWeight.w700)),
              ),
            ),
          )
        else
          ..._txs.map(
            (tx) => Card(
              margin: const EdgeInsets.only(bottom: 8),
              child: ListTile(
                title: Text(tx.description, style: const TextStyle(fontSize: 12.5)),
                subtitle: Text(tx.createdAt, style: const TextStyle(fontSize: 11)),
                trailing: Text(
                  '${tx.amount >= 0 ? '+' : '-'}${widget.appState.formatPrice(tx.amount.abs())}',
                  style: TextStyle(
                    color: tx.amount >= 0 ? LuxuryColors.emerald : LuxuryColors.rose,
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ),
            ),
          ),
      ],
    );
  }
}
