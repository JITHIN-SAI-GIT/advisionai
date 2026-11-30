import { cn } from '@/lib/utils';

interface OutlineNumberProps {
  children: string;
  className?: string;
  dark?: boolean;
}

export function OutlineNumber({ children, className, dark }: OutlineNumberProps) {
  return (
    <span
      aria-hidden
      className={cn(
        'font-display font-bold leading-none select-none pointer-events-none',
        dark ? 'text-paper' : 'text-ink',
        className,
      )}
      style={{
        WebkitTextStroke: `2px ${dark ? '#F5F5F0' : '#0A0A0A'}`,
        WebkitTextFillColor: 'transparent',
        color: 'transparent',
      }}
    >
      {children}
    </span>
  );
}
