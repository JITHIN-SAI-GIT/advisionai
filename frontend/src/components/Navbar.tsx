import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Instagram, Twitter, Linkedin, Github, LogOut } from 'lucide-react';
import { Logo } from './Logo';
import { useAuth } from '@/lib/auth-context';

export function Navbar() {
  const location = useLocation();
  const navigate = useNavigate();
  const { currentUser, logout } = useAuth();
  const isHome = location.pathname === '/';

  const sectionLinks: { label: string; href: string }[] = isHome
    ? [
        { label: 'About', href: '#top' },
        { label: 'Features', href: '#features' },
        { label: 'How it works', href: '#how-it-works' },
        { label: 'Tech', href: '#tech' },
      ]
    : [
        { label: 'Home', href: '/' },
        { label: 'Analyze', href: '/analyze' },
      ];

  const handleLogout = () => {
    logout();
    navigate('/');
  };

  return (
    <header className="fixed top-0 left-0 right-0 z-50 bg-ink/80 backdrop-blur-md border-b border-white/10">
      <nav className="mx-auto flex max-w-7xl items-center justify-between px-6 py-4 lg:px-10">
        <Logo dark />

        <div className="hidden items-center gap-8 lg:flex">
          {sectionLinks.map((link) =>
            link.href.startsWith('#') ? (
              <a
                key={link.label}
                href={link.href}
                className="nav-link font-body text-sm text-paper/70 transition-colors hover:text-paper"
              >
                {link.label}
              </a>
            ) : (
              <Link
                key={link.label}
                to={link.href}
                className="nav-link font-body text-sm text-paper/70 transition-colors hover:text-paper"
              >
                {link.label}
              </Link>
            ),
          )}
        </div>

        <div className="flex items-center gap-3">
          <div className="hidden items-center gap-2 md:flex">
            {[
              { Icon: Instagram, href: 'https://instagram.com', label: 'Instagram' },
              { Icon: Twitter, href: 'https://twitter.com', label: 'Twitter' },
              { Icon: Linkedin, href: 'https://www.linkedin.com/in/ravi-jithinsai-b146a032a/', label: 'LinkedIn' },
              { Icon: Github, href: 'https://github.com', label: 'GitHub' },
            ].map(({ Icon, href, label }, i) => (
              <a
                key={i}
                href={href}
                target={href !== '#' ? '_blank' : undefined}
                rel={href !== '#' ? 'noopener noreferrer' : undefined}
                className="flex h-9 w-9 items-center justify-center rounded-full border border-white/20 text-paper/60 transition-colors hover:border-coral hover:text-coral"
                aria-label={label}
              >
                <Icon className="h-4 w-4" />
              </a>
            ))}
          </div>

          {currentUser ? (
            /* ── Authenticated state ─────────────────────────────── */
            <div className="flex items-center gap-3">
              <span className="hidden max-w-[140px] truncate font-body text-sm text-paper/70 sm:block">
                {currentUser.name}
              </span>
              <button
                onClick={handleLogout}
                id="navbar-logout"
                className="btn-micro flex items-center gap-2 rounded-full border-2 border-paper/30 px-4 py-2 font-display text-xs font-semibold uppercase tracking-wide text-paper/70 transition-colors hover:border-coral hover:text-coral"
              >
                <LogOut className="h-3.5 w-3.5" />
                Log Out
              </button>
            </div>
          ) : (
            /* ── Unauthenticated state ───────────────────────────── */
            <div className="flex items-center gap-2">
              <Link
                id="navbar-login"
                to="/login"
                className="btn-micro rounded-full border-2 border-paper/30 px-5 py-2.5 font-display text-sm font-semibold uppercase tracking-wide text-paper/70 transition-colors hover:border-paper hover:text-paper"
              >
                Log In
              </Link>
              <Link
                id="navbar-signup"
                to="/signup"
                className="btn-micro rounded-full border-2 border-paper bg-paper px-5 py-2.5 font-display text-sm font-semibold uppercase tracking-wide text-ink transition-colors hover:bg-transparent hover:text-paper"
              >
                Sign Up
              </Link>
            </div>
          )}
        </div>
      </nav>
    </header>
  );
}
