import React, { Component, type ReactNode } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { DashboardPage } from './views/DashboardPage';
import { MarketplacePage } from './views/MarketplacePage';
import { CreateCoinPage } from './views/CreateCoinPage';
import { WalletPage } from './views/WalletPage';
import { AdminDashboardPage } from './views/AdminDashboardPage';
import { LoginPage } from './views/LoginPage';
import { SignupPage } from './views/SignupPage';
import { ForgotPasswordPage } from './views/ForgotPasswordPage';
import { ChatPage } from './views/ChatPage';
import { ReceiptPage } from './views/ReceiptPage';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, errorMessage: error?.message || 'Unexpected application error' };
  }

  handleReload = () => {
    window.location.href = '/dashboard';
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#070B14] flex flex-col items-center justify-center p-6 text-center text-slate-100">
          <div className="w-14 h-14 rounded-2xl bg-amber-500/10 text-amber-400 flex items-center justify-center mb-4">
            <AlertTriangle className="w-7 h-7" />
          </div>
          <h1 className="text-xl font-bold text-white mb-2">SIMPLE 2X</h1>
          <p className="text-sm text-slate-400 max-w-md mb-6">
            Something went wrong while rendering the page. Your account and wallet records remain safe.
          </p>
          <button
            onClick={this.handleReload}
            className="px-5 py-2.5 bg-[#D4AF37] hover:bg-[#EAB308] text-[#070B14] text-sm font-bold rounded-xl flex items-center gap-2 transition-all"
          >
            <RefreshCw className="w-4 h-4" />
            Reload Platform
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

function AppContent() {
  const { currentRoute } = useAuth();
  const route = (currentRoute || '/').toLowerCase().replace(/\/$/, '') || '/';

  if (route === '/marketplace') return <MarketplacePage />;
  if (route === '/create-coin') return <CreateCoinPage />;
  if (route === '/wallet') return <WalletPage />;
  if (route === '/admin') return <AdminDashboardPage />;
  if (route === '/login') return <LoginPage />;
  if (route === '/signup') return <SignupPage />;
  if (route === '/forgot-password') return <ForgotPasswordPage />;
  if (route === '/chat') return <ChatPage />;
  if (route === '/receipt') return <ReceiptPage />;
  return <DashboardPage />;
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <AppContent />
      </AuthProvider>
    </ErrorBoundary>
  );
}
