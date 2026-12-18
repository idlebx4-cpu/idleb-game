import { Component, type ErrorInfo, type ReactNode } from 'react';
import { RefreshCw, ShieldAlert } from 'lucide-react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    message: '',
  };

  public static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message || 'حدث خطأ غير متوقع في التطبيق',
    };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    console.error('Application ErrorBoundary caught:', error, errorInfo);
  }

  public render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div
          dir="rtl"
          className="min-h-screen bg-[#0B0B0D] text-[#F3F1EF] flex items-center justify-center p-6"
        >
          <div className="w-full max-w-md rounded-3xl border border-white/[0.1] bg-[#141417] p-7 text-center space-y-5 shadow-2xl">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-rose-500/30 bg-rose-950/30 text-rose-300">
              <ShieldAlert className="h-7 w-7" />
            </div>
            <div className="space-y-2">
              <h1 className="text-lg font-bold text-[#F3F1EF]">تعذر عرض هذه الصفحة</h1>
              <p className="text-xs leading-relaxed text-[#9A989E]">
                حدث خطأ تقني مؤقت أثناء الاتصال ببيانات المتجر. يمكنك تحديث الصفحة للمتابعة بأمان.
              </p>
            </div>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl luxury-burgundy py-3 text-xs font-semibold text-[#F3F1EF] cursor-pointer"
            >
              <RefreshCw className="h-4 w-4 text-[#C5A46D]" />
              <span>تحديث الصفحة</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
