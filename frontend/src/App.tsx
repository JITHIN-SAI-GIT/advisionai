import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { Navbar } from '@/components/Navbar';
import { Hero } from '@/components/Hero';
import { MetricsSection } from '@/components/MetricsSection';
import { ConnectSection } from '@/components/ConnectSection';
import { ExplainableSection } from '@/components/ExplainableSection';
import { TechSection } from '@/components/TechSection';
import { CTASection } from '@/components/CTASection';
import { Footer } from '@/components/Footer';
import { AnalyzePage } from '@/components/AnalyzePage';
import { LoginPage } from '@/components/LoginPage';
import { SignupPage } from '@/components/SignupPage';
import { ChatWidget } from '@/components/ChatWidget';
import { useAuth } from '@/lib/auth-context';

function HomePage() {
  return (
    <>
      <main>
        <Hero />
        <MetricsSection />
        <ConnectSection />
        <ExplainableSection />
        <TechSection />
        <CTASection />
      </main>
      <Footer />
    </>
  );
}

/** Redirects unauthenticated users to /login while auth is loading shows nothing */
function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { currentUser, loading } = useAuth();

  if (loading) {
    // Avoid a flash of the login page while the JWT is being validated
    return null;
  }

  if (!currentUser) {
    return <Navigate to="/login" replace />;
  }

  return <>{children}</>;
}

function App() {
  return (
    <BrowserRouter>
      <div className="min-h-screen bg-ink">
        <Navbar />
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route
            path="/analyze"
            element={
              <ProtectedRoute>
                <AnalyzePage />
              </ProtectedRoute>
            }
          />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/signup" element={<SignupPage />} />
        </Routes>
        <ChatWidget />
      </div>
    </BrowserRouter>
  );
}

export default App;
