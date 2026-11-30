import { Link } from 'react-router-dom';

export function Logo({ dark }: { dark?: boolean }) {
  return (
    <Link to="/" className="flex items-center gap-2.5">
      <div className="flex h-10 w-10 items-center justify-center overflow-hidden rounded-md border-2 border-transparent">
        <img 
          src="/logo.png" 
          alt="AdVision AI Logo" 
          className="h-full w-full object-cover"
        />
      </div>
      <span
        className={`font-display text-xl font-bold tracking-tight ${
          dark ? 'text-paper' : 'text-ink'
        }`}
      >
        AdVision<span style={{ color: '#D4A84F' }}> AI</span>
      </span>
    </Link>
  );
}
