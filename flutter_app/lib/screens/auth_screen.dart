import 'package:flutter/material.dart';
import '../core/theme.dart';
import '../providers/app_state.dart';

class AuthScreen extends StatefulWidget {
  final AppState appState;
  final VoidCallback onSuccess;

  const AuthScreen({
    super.key,
    required this.appState,
    required this.onSuccess,
  });

  @override
  State<AuthScreen> createState() => _AuthScreenState();
}

class _AuthScreenState extends State<AuthScreen> {
  bool _isRegister = false;
  bool _loading = false;
  String _error = '';

  final _nameCtrl = TextEditingController();
  final _emailCtrl = TextEditingController();
  final _phoneCtrl = TextEditingController();
  final _passCtrl = TextEditingController();
  final _confirmCtrl = TextEditingController();

  @override
  void dispose() {
    _nameCtrl.dispose();
    _emailCtrl.dispose();
    _phoneCtrl.dispose();
    _passCtrl.dispose();
    _confirmCtrl.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    setState(() {
      _loading = true;
      _error = '';
    });
    try {
      if (_isRegister) {
        await widget.appState.register(
          fullName: _nameCtrl.text,
          email: _emailCtrl.text,
          phone: _phoneCtrl.text,
          password: _passCtrl.text,
          confirmPassword: _confirmCtrl.text,
        );
      } else {
        await widget.appState.login(_emailCtrl.text, _passCtrl.text);
      }
      widget.onSuccess();
    } catch (e) {
      setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return ListView(
      padding: const EdgeInsets.all(20),
      children: [
        const SizedBox(height: 16),
        Text(
          _isRegister ? 'إنشاء حساب جديد' : 'تسجيل الدخول',
          style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w800),
        ),
        const SizedBox(height: 6),
        Text(
          _isRegister
              ? 'أنشئ حسابك لبدء شحن الألعاب وإدارة محفظتك.'
              : 'سجّل دخولك للوصول إلى محفظتك وسجل طلباتك.',
          style: const TextStyle(color: LuxuryColors.textSecondary, fontSize: 12.5),
        ),
        const SizedBox(height: 20),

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

        if (_isRegister) ...[
          TextField(
            controller: _nameCtrl,
            decoration: const InputDecoration(labelText: 'الاسم الكامل'),
          ),
          const SizedBox(height: 12),
          TextField(
            controller: _phoneCtrl,
            keyboardType: TextInputType.phone,
            decoration: const InputDecoration(labelText: 'رقم الهاتف'),
          ),
          const SizedBox(height: 12),
        ],

        TextField(
          controller: _emailCtrl,
          keyboardType: TextInputType.emailAddress,
          decoration: const InputDecoration(labelText: 'البريد الإلكتروني'),
        ),
        const SizedBox(height: 12),
        TextField(
          controller: _passCtrl,
          obscureText: true,
          decoration: const InputDecoration(labelText: 'كلمة المرور'),
        ),
        if (_isRegister) ...[
          const SizedBox(height: 12),
          TextField(
            controller: _confirmCtrl,
            obscureText: true,
            decoration: const InputDecoration(labelText: 'تأكيد كلمة المرور'),
          ),
        ],
        const SizedBox(height: 20),
        ElevatedButton(
          style: ElevatedButton.styleFrom(
            backgroundColor: LuxuryColors.burgundyPrimary,
            foregroundColor: LuxuryColors.textPrimary,
            padding: const EdgeInsets.symmetric(vertical: 15),
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
          ),
          onPressed: _loading ? null : _submit,
          child: Text(
            _loading
                ? 'جارٍ المعالجة...'
                : _isRegister
                    ? 'إنشاء الحساب'
                    : 'دخول',
            style: const TextStyle(fontWeight: FontWeight.w700),
          ),
        ),
        const SizedBox(height: 12),
        TextButton(
          onPressed: () => setState(() {
            _isRegister = !_isRegister;
            _error = '';
          }),
          child: Text(
            _isRegister ? 'لديك حساب بالفعل؟ تسجيل الدخول' : 'مستخدم جديد؟ أنشئ حسابك الآن',
            style: const TextStyle(color: LuxuryColors.gold),
          ),
        ),
      ],
    );
  }
}
