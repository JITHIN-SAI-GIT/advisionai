import { Link } from 'react-router-dom';

export function Footer() {
  const links = [
    { label: 'About', href: '/#top' },
    { label: 'Features', href: '/#features' },
    { label: 'How it works', href: '/#how-it-works' },
    { label: 'Tech', href: '/#tech' },
    { label: 'Analyze an ad', href: '/analyze' },
  ];

  return (
    <footer className="bg-ink px-6 py-12 lg:px-10" style={{ borderTop: '1px solid rgba(212,168,79,0.10)' }}>
      <div className="mx-auto max-w-7xl">
        <div className="flex flex-col items-start justify-between gap-8 md:flex-row md:items-center">
          {/* Logo — image + gold "AI" text */}
          <Link to="/" className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center overflow-hidden rounded-md">
              <img src="/logo.png" alt="AdVision AI Logo" className="h-full w-full object-cover" />
            </div>
            <span className="font-display text-xl font-bold tracking-tight text-paper">
              AdVision<span style={{ color: '#D4A84F' }}> AI</span>
            </span>
          </Link>

          {/* Links */}
          <div className="flex flex-wrap gap-x-6 gap-y-2">
            {links.map((link) => (
              <Link
                key={link.label}
                to={link.href}
                className="font-body text-sm text-silver/60 transition-colors hover:text-gold"
              >
                {link.label}
              </Link>
            ))}
          </div>
        </div>

        {/* Divider */}
        <div className="my-8 h-px" style={{ background: 'rgba(212,168,79,0.12)' }} />

        {/* Credit */}
        <div className="flex flex-col gap-2 text-left md:flex-row md:items-center md:justify-between">
          <p className="font-body text-sm text-silver/40">
            AdVision AI · Batch 10 · Dept of AIML, Malla Reddy University
          </p>
          <p className="font-body text-sm text-silver/30">
            © 2026 AdVision AI. All rights reserved.
          </p>
        </div>
      </div>
    </footer>
  );
}
