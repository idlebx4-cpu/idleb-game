import 'dart:io';
import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:image_picker/image_picker.dart';
import '../core/theme.dart';
import '../models/models.dart';
import '../providers/app_state.dart';

class ProductDetailScreen extends StatefulWidget {
  final ProductItem product;
  final AppState appState;
  final VoidCallback onRequireLogin;
  final VoidCallback onOrderCompleted;

  const ProductDetailScreen({
    super.key,
    required this.product,
    required this.appState,
    required this.onRequireLogin,
    required this.onOrderCompleted,
  });

  @override
  State<ProductDetailScreen> createState() => _ProductDetailScreenState();
}

class _ProductDetailScreenState extends State<ProductDetailScreen> {
  late int _quantity;
  final Map<String, TextEditingController> _inputCtrls = {};
  final TextEditingController _refCtrl = TextEditingController();

  String _paymentChoice = 'wallet';
  int _selectedPmId = 0;
  String _step = 'configure'; // configure | pay | success

  int? _createdOrderId;
  String _createdOrderNumber = '';
  double _authoritativeTotal = 0.0;
  File? _proofFile;
  bool _submitting = false;
  String _error = '';

  @override
  void initState() {
    super.initState();
    final p = widget.product;
    _quantity = p.packageOptions.isNotEmpty
        ? int.tryParse(p.packageOptions.first) ?? 1
        : p.minQty;
    for (final param in p.params) {
      _inputCtrls[param] = TextEditingController();
    }
    if (widget.appState.paymentMethods.isNotEmpty) {
      _selectedPmId = widget.appState.paymentMethods.first.id;
    }
    final user = widget.appState.user;
    if (user == null || user.walletBalance < p.sellingPrice * _quantity) {
      _paymentChoice = 'manual';
    }
  }

  @override
  void dispose() {
    for (final c in _inputCtrls.values) {
      c.dispose();
    }
    _refCtrl.dispose();
    super.dispose();
  }

  Future<void> _confirmOrder() async {
    setState(() => _error = '');
    final p = widget.product;
    if (!p.isAvailable) {
      setState(() => _error = 'هذا المنتج غير متوفر حالياً');
      return;
    }
    if (widget.appState.user == null) {
      widget.onRequireLogin();
      return;
    }
    final inputs = <String, String>{};
    for (final param in p.params) {
      final val = _inputCtrls[param]?.text.trim() ?? '';
      if (val.isEmpty) {
        setState(() => _error = 'يرجى إدخال $param');
        return;
      }
      inputs[param] = val;
    }

    setState(() => _submitting = true);
    try {
      final res = await widget.appState.api.postJson('/api/orders', {
        'pay_with_wallet': _paymentChoice == 'wallet',
        if (_paymentChoice == 'manual') 'payment_method_id': _selectedPmId,
        'items': [
          {
            'product_id': p.id,
            'quantity': _quantity,
            'customer_inputs': inputs,
          }
        ],
      });
      final orders = (res['orders'] as List? ?? []);
      if (orders.isNotEmpty) {
        final first = orders.first as Map<String, dynamic>;
        _createdOrderId = (first['id'] as num?)?.toInt();
        _createdOrderNumber = first['order_number']?.toString() ?? '';
        _authoritativeTotal = (first['total_price'] as num?)?.toDouble() ?? 0.0;
      }
      if (_paymentChoice == 'wallet') {
        await widget.appState.loadSession();
        setState(() => _step = 'success');
      } else {
        setState(() => _step = 'pay');
      }
    } catch (e) {
      setState(() => _error = e.toString());
    } finally {
      setState(() => _submitting = false);
    }
  }

  Future<void> _pickAndUploadProof() async {
    if (_createdOrderId == null || _proofFile == null) {
      setState(() => _error = 'يرجى اختيار صورة إثبات التحويل أولاً');
      return;
    }
    setState(() {
      _error = '';
      _submitting = true;
    });
    try {
      await widget.appState.api.postMultipart(
        path: '/api/orders/$_createdOrderId/payment-proof',
        file: _proofFile!,
        fileField: 'proof_image',
        fields: {'transfer_reference': _refCtrl.text.trim()},
      );
      setState(() => _step = 'success');
    } catch (e) {
      setState(() => _error = e.toString());
    } finally {
      setState(() => _submitting = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final p = widget.product;
    final user = widget.appState.user;
    final total = p.sellingPrice * _quantity;
    final hasBalance = (user?.walletBalance ?? 0.0) >= total;
    final pm = widget.appState.paymentMethods.firstWhere(
      (m) => m.id == _selectedPmId,
      orElse: () => widget.appState.paymentMethods.isNotEmpty
          ? widget.appState.paymentMethods.first
          : PaymentMethodItem(
              id: 0,
              code: 'sham_cash',
              name: 'شام كاش',
              accountNumber: '',
              accountHolder: '',
              qrImageUrl: '',
              instructions: '',
            ),
    );

    return Scaffold(
      appBar: AppBar(
        title: Text(p.name, style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w700)),
        actions: [
          IconButton(
            onPressed: () => widget.appState.toggleFavorite(p.id),
            icon: Icon(
              widget.appState.favoriteIds.contains(p.id)
                  ? Icons.favorite
                  : Icons.favorite_border,
              color: LuxuryColors.gold,
            ),
          ),
        ],
      ),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          ClipRRect(
            borderRadius: BorderRadius.circular(18),
            child: AspectRatio(
              aspectRatio: 16 / 10,
              child: p.imageUrl.isNotEmpty
                  ? CachedNetworkImage(
                      imageUrl: widget.appState.api.resolveUrl(p.imageUrl),
                      fit: BoxFit.cover,
                    )
                  : Container(color: LuxuryColors.bgSecondary),
            ),
          ),
          const SizedBox(height: 16),
          Text(
            p.categoryName,
            style: const TextStyle(color: LuxuryColors.gold, fontSize: 11.5),
          ),
          const SizedBox(height: 4),
          Text(
            p.name,
            style: const TextStyle(
              color: LuxuryColors.textPrimary,
              fontSize: 20,
              fontWeight: FontWeight.w800,
            ),
          ),
          const SizedBox(height: 6),
          Text(
            p.description,
            style: const TextStyle(color: LuxuryColors.textSecondary, fontSize: 13, height: 1.5),
          ),
          const SizedBox(height: 18),

          if (_error.isNotEmpty)
            Container(
              margin: const EdgeInsets.only(bottom: 14),
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: LuxuryColors.rose.withOpacity(0.12),
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: LuxuryColors.rose.withOpacity(0.4)),
              ),
              child: Text(_error, style: const TextStyle(color: LuxuryColors.rose, fontSize: 12.5)),
            ),

          if (_step == 'configure') ...[
            if (p.packageOptions.isNotEmpty) ...[
              const Text('اختر الباقة:', style: TextStyle(fontSize: 12.5, color: LuxuryColors.textSecondary)),
              const SizedBox(height: 8),
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: p.packageOptions.map((opt) {
                  final val = int.tryParse(opt) ?? 1;
                  final active = _quantity == val;
                  return ChoiceChip(
                    label: Text(opt),
                    selected: active,
                    selectedColor: LuxuryColors.burgundyPrimary,
                    backgroundColor: LuxuryColors.bgSecondary,
                    onSelected: (_) => setState(() => _quantity = val),
                  );
                }).toList(),
              ),
              const SizedBox(height: 14),
            ] else if (p.productType == 'quantity') ...[
              Text(
                'الكمية (${p.minQty} - ${p.maxQty})',
                style: const TextStyle(fontSize: 12.5, color: LuxuryColors.textSecondary),
              ),
              const SizedBox(height: 8),
              TextFormField(
                initialValue: '$_quantity',
                keyboardType: TextInputType.number,
                onChanged: (v) => setState(() => _quantity = int.tryParse(v) ?? p.minQty),
              ),
              const SizedBox(height: 14),
            ],

            ...p.params.map(
              (param) => Padding(
                padding: const EdgeInsets.only(bottom: 12),
                child: TextField(
                  controller: _inputCtrls[param],
                  decoration: InputDecoration(
                    labelText: param,
                    hintText: 'أدخل $param',
                  ),
                ),
              ),
            ),

            const SizedBox(height: 6),
            const Text('وسيلة الدفع', style: TextStyle(fontSize: 12.5, color: LuxuryColors.textSecondary)),
            const SizedBox(height: 8),
            if (user != null)
              RadioListTile<String>(
                value: 'wallet',
                groupValue: _paymentChoice,
                activeColor: LuxuryColors.gold,
                title: const Text('الدفع الفوري من رصيد المحفظة', style: TextStyle(fontSize: 13.5)),
                subtitle: Text(
                  'الرصيد المتاح: ${widget.appState.formatPrice(user.walletBalance)}',
                  style: TextStyle(
                    fontSize: 11.5,
                    color: hasBalance ? LuxuryColors.emerald : LuxuryColors.rose,
                  ),
                ),
                onChanged: (v) => setState(() => _paymentChoice = v ?? 'wallet'),
              ),
            ...widget.appState.paymentMethods.map(
              (m) => RadioListTile<String>(
                value: 'manual_${m.id}',
                groupValue: _paymentChoice == 'manual' ? 'manual_$_selectedPmId' : _paymentChoice,
                activeColor: LuxuryColors.gold,
                title: Text(m.name, style: const TextStyle(fontSize: 13.5)),
                subtitle: const Text('تحويل يدوي وإرفاق إيصال الدفع', style: TextStyle(fontSize: 11.5)),
                onChanged: (_) => setState(() {
                  _paymentChoice = 'manual';
                  _selectedPmId = m.id;
                }),
              ),
            ),

            const SizedBox(height: 16),
            Container(
              padding: const EdgeInsets.all(14),
              decoration: BoxDecoration(
                color: LuxuryColors.bgSecondary,
                borderRadius: BorderRadius.circular(14),
                border: Border.all(color: LuxuryColors.hairline),
              ),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  const Text('الإجمالي المستحق', style: TextStyle(fontSize: 13.5)),
                  Text(
                    widget.appState.formatPrice(total),
                    style: const TextStyle(
                      color: LuxuryColors.gold,
                      fontSize: 18,
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 16),
            ElevatedButton(
              style: ElevatedButton.styleFrom(
                backgroundColor: LuxuryColors.burgundyPrimary,
                foregroundColor: LuxuryColors.textPrimary,
                padding: const EdgeInsets.symmetric(vertical: 15),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
              ),
              onPressed: _submitting ? null : _confirmOrder,
              child: Text(
                _submitting
                    ? 'جارٍ تنفيذ الطلب...'
                    : user == null
                        ? 'سجّل الدخول لإتمام الطلب'
                        : 'تأكيد الطلب والمتابعة',
                style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 14),
              ),
            ),
          ] else if (_step == 'pay') ...[
            Container(
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                color: LuxuryColors.bgSecondary,
                borderRadius: BorderRadius.circular(16),
                border: Border.all(color: LuxuryColors.gold.withOpacity(0.35)),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('رقم الطلب: $_createdOrderNumber',
                      style: const TextStyle(color: LuxuryColors.gold, fontWeight: FontWeight.w700)),
                  const SizedBox(height: 6),
                  Text('المبلغ المطلوب تحويله: ${widget.appState.formatPrice(_authoritativeTotal)}',
                      style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
                  const Divider(color: LuxuryColors.hairline, height: 22),
                  Text('الحساب: ${pm.accountHolder}', style: const TextStyle(fontSize: 13)),
                  const SizedBox(height: 6),
                  Row(
                    children: [
                      Expanded(
                        child: Text(pm.accountNumber,
                            style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
                      ),
                      IconButton(
                        onPressed: () {
                          Clipboard.setData(ClipboardData(text: pm.accountNumber));
                          ScaffoldMessenger.of(context).showSnackBar(
                            const SnackBar(content: Text('تم نسخ رقم الحساب')),
                          );
                        },
                        icon: const Icon(Icons.copy, size: 18, color: LuxuryColors.gold),
                      ),
                    ],
                  ),
                ],
              ),
            ),
            const SizedBox(height: 14),
            TextField(
              controller: _refCtrl,
              decoration: const InputDecoration(
                labelText: 'رقم مرجع التحويل (اختياري)',
              ),
            ),
            const SizedBox(height: 12),
            OutlinedButton.icon(
              onPressed: () async {
                final picked = await ImagePicker().pickImage(source: ImageSource.gallery);
                if (picked != null) {
                  setState(() => _proofFile = File(picked.path));
                }
              },
              icon: const Icon(Icons.upload_file, color: LuxuryColors.gold),
              label: Text(
                _proofFile != null ? 'تم اختيار صورة الإيصال' : 'اختيار صورة إيصال شام كاش',
                style: const TextStyle(color: LuxuryColors.textPrimary),
              ),
            ),
            const SizedBox(height: 14),
            ElevatedButton(
              style: ElevatedButton.styleFrom(
                backgroundColor: LuxuryColors.burgundyPrimary,
                foregroundColor: LuxuryColors.textPrimary,
                padding: const EdgeInsets.symmetric(vertical: 14),
              ),
              onPressed: _submitting ? null : _pickAndUploadProof,
              child: Text(_submitting ? 'جارٍ الرفع...' : 'إرسال إثبات الدفع للمراجعة'),
            ),
          ] else ...[
            Container(
              padding: const EdgeInsets.all(24),
              decoration: BoxDecoration(
                color: LuxuryColors.bgSecondary,
                borderRadius: BorderRadius.circular(18),
                border: Border.all(color: LuxuryColors.emerald.withOpacity(0.4)),
              ),
              child: Column(
                children: [
                  const Icon(Icons.check_circle_outline, color: LuxuryColors.emerald, size: 54),
                  const SizedBox(height: 12),
                  const Text('تم تسجيل الطلب بنجاح',
                      style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800)),
                  const SizedBox(height: 6),
                  Text('رقم الطلب: $_createdOrderNumber',
                      style: const TextStyle(color: LuxuryColors.gold)),
                  const SizedBox(height: 18),
                  ElevatedButton(
                    style: ElevatedButton.styleFrom(
                      backgroundColor: LuxuryColors.burgundyPrimary,
                      foregroundColor: LuxuryColors.textPrimary,
                    ),
                    onPressed: () {
                      Navigator.of(context).pop();
                      widget.onOrderCompleted();
                    },
                    child: const Text('عرض الطلب في طلباتي'),
                  ),
                ],
              ),
            ),
          ],
        ],
      ),
    );
  }
}
