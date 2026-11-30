import { motion, useReducedMotion, type Variants } from 'framer-motion';
import { MousePointerClick, Heart, Target, TrendingUp } from 'lucide-react';
import { OutlineNumber } from './OutlineNumber';
import { Reveal, NumeralReveal } from './anim/Reveal';

const EASE = [0.25, 0.1, 0.25, 1] as const;

export function MetricsSection() {
  return (
    <section id="features" className="relative overflow-hidden bg-paper px-6 py-24 lg:px-10 lg:py-32">
      <NumeralReveal className="pointer-events-none absolute -top-6 left-6 text-[180px] lg:text-[260px] opacity-[0.06]">
        <OutlineNumber className="text-[180px] lg:text-[260px]">02</OutlineNumber>
      </NumeralReveal>

      <div className="mx-auto max-w-7xl">
        {/* Header */}
        <Reveal>
          <div className="max-w-3xl">
            <div className="mb-6 flex items-center gap-3">
              <span className="h-2 w-2 rounded-full bg-coral" />
              <span className="font-display text-xs font-semibold uppercase tracking-[0.25em] text-ink/50">
                Access metrics
              </span>
            </div>
            <h2 className="font-display text-4xl font-bold uppercase leading-[0.95] tracking-tight text-ink sm:text-5xl lg:text-6xl">
              Every metric<br />that matters
            </h2>
            <p className="mt-6 max-w-xl font-body text-base leading-relaxed text-ink/60 lg:text-lg">
              Get pre-launch predictions across three core performance dimensions — click-through rate,
              engagement, and conversion probability — each explained by the model so you understand the
              "why" behind every number.
            </p>
          </div>
        </Reveal>

        {/* Staggered cards — dealt into place */}
        <StaggeredCards />
      </div>
    </section>
  );
}

function StaggeredCards() {
  const reduce = useReducedMotion();

  const container: Variants = {
    hidden: {},
    visible: {
      transition: { staggerChildren: reduce ? 0 : 0.18, delayChildren: 0.1 },
    },
  };

  // Each card slides in from a different direction — like being dealt
  const cardVariants: Variants[] = [
    {
      hidden: { opacity: 0, x: -50, y: 20 },
      visible: { opacity: 1, x: 0, y: 0, transition: { duration: 0.5, ease: EASE } },
    },
    {
      hidden: { opacity: 0, x: 0, y: 60 },
      visible: { opacity: 1, x: 0, y: 0, transition: { duration: 0.5, ease: EASE } },
    },
    {
      hidden: { opacity: 0, x: 50, y: 20 },
      visible: { opacity: 1, x: 0, y: 0, transition: { duration: 0.5, ease: EASE } },
    },
  ];

  if (reduce) {
    return (
      <div className="mt-16 grid gap-6 md:grid-cols-3 md:gap-4">
        <MetricCard icon={MousePointerClick} color="coral" label="Click-Through Rate" value="4.7%" delta="+18%" description="Predicted CTR based on creative features, placement, and audience match." bars={[35, 52, 48, 70, 62, 88]} highlightIndex={5} />
        <MetricCard icon={Heart} color="mustard" label="Engagement Score" value="87%" delta="+12%" description="Likes, shares, comments, and time-spent forecasts across channels." bars={[40, 58, 72, 65, 80, 94]} highlightIndex={4} className="md:mt-12" />
        <MetricCard icon={Target} color="mint" label="Conversion Probability" value="12.3%" delta="+5%" description="Likelihood of conversion events — purchases, signups, downloads." bars={[25, 38, 45, 55, 68, 82]} highlightIndex={3} className="md:mt-24" />
      </div>
    );
  }

  return (
    <motion.div
      className="mt-16 grid gap-6 md:grid-cols-3 md:gap-4"
      variants={container}
      initial="hidden"
      whileInView="visible"
      viewport={{ once: true, margin: '0px 0px -10% 0px' }}
    >
      <motion.div variants={cardVariants[0]}>
        <MetricCard icon={MousePointerClick} color="coral" label="Click-Through Rate" value="4.7%" delta="+18%" description="Predicted CTR based on creative features, placement, and audience match." bars={[35, 52, 48, 70, 62, 88]} highlightIndex={5} />
      </motion.div>
      <motion.div variants={cardVariants[1]}>
        <MetricCard icon={Heart} color="mustard" label="Engagement Score" value="87%" delta="+12%" description="Likes, shares, comments, and time-spent forecasts across channels." bars={[40, 58, 72, 65, 80, 94]} highlightIndex={4} className="md:mt-12" />
      </motion.div>
      <motion.div variants={cardVariants[2]}>
        <MetricCard icon={Target} color="mint" label="Conversion Probability" value="12.3%" delta="+5%" description="Likelihood of conversion events — purchases, signups, downloads." bars={[25, 38, 45, 55, 68, 82]} highlightIndex={3} className="md:mt-24" />
      </motion.div>
    </motion.div>
  );
}

interface MetricCardProps {
  icon: React.ElementType;
  color: 'coral' | 'mustard' | 'mint';
  label: string;
  value: string;
  delta: string;
  description: string;
  bars: number[];
  highlightIndex: number;
  className?: string;
}

const colorMap = {
  coral: { bg: 'bg-coral', text: 'text-coral', border: 'border-coral' },
  mustard: { bg: 'bg-mustard', text: 'text-mustard', border: 'border-mustard' },
  mint: { bg: 'bg-mint', text: 'text-mint', border: 'border-mint' },
};

function MetricCard({
  icon: Icon,
  color,
  label,
  value,
  delta,
  description,
  bars,
  highlightIndex,
  className,
}: MetricCardProps) {
  const c = colorMap[color];
  return (
    <div className={`relative rounded-2xl border-2 border-ink bg-white p-6 ${className ?? ''}`}>
      {/* Icon circle */}
      <div className={`mb-5 flex h-12 w-12 items-center justify-center rounded-full ${c.bg}`}>
        <Icon className="h-6 w-6 text-ink" strokeWidth={2} />
      </div>

      <p className="font-body text-xs uppercase tracking-wider text-ink/40">{label}</p>
      <div className="mt-1 flex items-end justify-between">
        <p className={`font-display text-4xl font-bold ${c.text}`}>{value}</p>
        <div className="flex items-center gap-1">
          <TrendingUp className={`h-4 w-4 ${c.text}`} />
          <span className={`font-display text-sm font-semibold ${c.text}`}>{delta}</span>
        </div>
      </div>

      {/* Mini bar chart */}
      <div className="mt-5 flex items-end gap-1.5" style={{ height: '60px' }}>
        {bars.map((b, i) => (
          <div key={i} className="flex-1">
            <div
              className={`w-full rounded-t ${i === highlightIndex ? c.bg : 'bg-ink/10'}`}
              style={{ height: `${b}px` }}
            />
          </div>
        ))}
      </div>

      <p className="mt-5 font-body text-sm leading-relaxed text-ink/50">{description}</p>
    </div>
  );
}
