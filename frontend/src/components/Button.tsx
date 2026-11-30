import { cn } from '@/lib/utils';

interface ButtonProps {
  children: React.ReactNode;
  variant?: 'dark' | 'light' | 'coral' | 'mustard' | 'mint';
  href?: string;
  className?: string;
}

const variantStyles: Record<string, string> = {
  dark: 'bg-ink text-paper border-ink hover:bg-paper hover:text-ink',
  light: 'bg-paper text-ink border-ink hover:bg-ink hover:text-paper',
  coral: 'bg-coral text-ink border-coral hover:bg-transparent hover:text-coral',
  mustard: 'bg-mustard text-ink border-mustard hover:bg-transparent hover:text-ink',
  mint: 'bg-mint text-ink border-mint hover:bg-transparent hover:text-ink',
};

export function Button({ children, variant = 'dark', href = '#', className }: ButtonProps) {
  return (
    <a
      href={href}
      className={cn(
        'btn-micro inline-flex items-center justify-center gap-2 rounded-full border-2 px-7 py-3.5 text-sm font-semibold tracking-wide uppercase transition-colors duration-200 font-display',
        variantStyles[variant],
        className,
      )}
    >
      {children}
    </a>
  );
}
