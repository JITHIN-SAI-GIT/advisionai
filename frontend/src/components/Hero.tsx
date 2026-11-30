import { Link } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';
import { ArrowRight, Play, Search, TrendingUp, BarChart3 } from 'lucide-react';
import { OutlineNumber } from './OutlineNumber';

const EASE = [0.25, 0.1, 0.25, 1] as const;

export function Hero() {
  const reduce = useReducedMotion();

  const container = {
    hidden: {},
    visible: {
      transition: { staggerChildren: reduce ? 0 : 0.15, delayChildren: 0.2 },
    },
  };

  const item = {
    hidden: { opacity: 0, y: 24 },
    visible: { opacity: 1, y: 0, transition: { duration: 0.5, ease: EASE } },
  };

  return (
    <section id="top" className="relative overflow-hidden bg-ink px-6 pb-24 pt-36 lg:px-10 lg:pb-32 lg:pt-44">
      {/* Subtle radial gold glow behind headline — very restrained */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 60% 40% at 20% 50%, rgba(212,168,79,0.06) 0%, transparent 70%)',
        }}
      />

      <OutlineNumber dark className="absolute -top-4 right-6 text-[180px] lg:text-[280px] opacity-[0.04]">
        01
      </OutlineNumber>

      <motion.div
        className="mx-auto grid max-w-7xl items-center gap-12 lg:grid-cols-2 lg:gap-8"
        variants={container}
        initial="hidden"
        animate="visible"
      >
        {/* Left: copy */}
        <div className="relative z-10">
          {/* Label: "See the future" — gold dot + gold text */}
          <motion.div className="mb-6 flex items-center gap-3" variants={item}>
            <span className="h-2 w-2 rounded-full bg-gold" />
            <span className="font-display text-xs font-semibold uppercase tracking-[0.25em] text-gold">
              See the future
            </span>
          </motion.div>

          {/* H1: "SEE THE / FUTURE OF" in warm white, "YOUR ADS" in gold gradient */}
          <motion.h1
            className="font-display text-5xl font-bold uppercase leading-[0.95] tracking-tight text-paper sm:text-6xl lg:text-7xl xl:text-8xl"
            variants={item}
          >
            See the<br />
            future of<br />
            <span
              style={{
                background: 'linear-gradient(135deg, #F2D38A 0%, #D4A84F 60%)',
                WebkitBackgroundClip: 'text',
                WebkitTextFillColor: 'transparent',
                backgroundClip: 'text',
              }}
            >
              your ads
            </span>
          </motion.h1>

          {/* Body paragraph — soft silver */}
          <motion.p
            className="mt-8 max-w-md font-body text-base leading-relaxed text-silver lg:text-lg"
            variants={item}
          >
            Predict advertisement performance before a campaign launches. AdVision AI uses
            multimodal deep learning and explainable AI to forecast CTR, engagement, and
            conversion probability — so you ship creative that converts.
          </motion.p>

          <motion.div className="mt-10 flex flex-wrap items-center gap-4" variants={item}>
            {/* Primary CTA: gold background, deep black text */}
            <Link
              to="/analyze"
              className="btn-micro group inline-flex items-center justify-center gap-2 rounded-full border-2 border-gold bg-gold px-7 py-3.5 font-display text-sm font-semibold uppercase tracking-wide text-ink transition-all duration-300 hover:border-champagne hover:bg-champagne hover:shadow-[0_0_24px_rgba(212,168,79,0.35)]"
            >
              Get Started <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5" />
            </Link>

            {/* Secondary CTA: white/off-white background, gold border on hover */}
            <Link
              to="/analyze"
              className="btn-micro inline-flex items-center justify-center gap-2 rounded-full border-2 border-paper/30 bg-paper/8 px-7 py-3.5 font-display text-sm font-semibold uppercase tracking-wide text-paper transition-all duration-300 hover:border-gold/60 hover:shadow-[0_0_16px_rgba(212,168,79,0.15)]"
            >
              <Play className="h-4 w-4" /> Try AdVision AI Now
            </Link>
          </motion.div>
        </div>

        {/* Right: illustration */}
        <motion.div
          className="relative flex items-center justify-center"
          variants={item}
        >
          <HeroIllustration />
        </motion.div>
      </motion.div>
    </section>
  );
}

function HeroIllustration() {
  return (
    <div className="relative w-full max-w-md">
      {/* Monitor frame — gold-tinted border */}
      <div className="relative rounded-2xl border border-gold/20 bg-white/[0.03] p-6 backdrop-blur-sm shadow-[0_0_40px_rgba(212,168,79,0.08)]">
        {/* Top bar */}
        <div className="mb-6 flex items-center justify-between">
          <div className="flex gap-1.5">
            {/* Window dots: gold, champagne, silver */}
            <span className="h-2.5 w-2.5 rounded-full bg-gold" />
            <span className="h-2.5 w-2.5 rounded-full bg-champagne/70" />
            <span className="h-2.5 w-2.5 rounded-full bg-silver/50" />
          </div>
          <BarChart3 className="h-4 w-4 text-paper/40" />
        </div>

        {/* Chart area */}
        <div className="space-y-4">
          {/* Big stat */}
          <div className="flex items-end justify-between">
            <div>
              <p className="font-body text-xs uppercase tracking-wider text-silver/60">Predicted CTR</p>
              <p className="font-display text-4xl font-bold text-champagne">4.7%</p>
            </div>
            <div className="flex items-center gap-1 text-gold">
              <TrendingUp className="h-4 w-4" />
              <span className="font-display text-sm font-semibold">+18%</span>
            </div>
          </div>

          {/* Bar chart — bars use gold/champagne for highlights */}
          <div className="flex items-end gap-2 pt-2">
            {[
              { h: '40%', c: 'bg-paper/10' },
              { h: '65%', c: 'bg-paper/10' },
              { h: '50%', c: 'bg-paper/10' },
              { h: '80%', c: 'bg-gold' },
              { h: '70%', c: 'bg-paper/10' },
              { h: '95%', c: 'bg-champagne' },
            ].map((bar, i) => (
              <div key={i} className="flex-1">
                <div className={`w-full rounded-t ${bar.c}`} style={{ height: bar.h }} />
              </div>
            ))}
          </div>

          {/* Lower row stats */}
          <div className="grid grid-cols-2 gap-3 pt-2">
            <div className="rounded-lg border border-gold/15 p-3">
              <p className="font-body text-xs text-silver/60">Engagement</p>
              <p className="font-display text-xl font-bold text-paper">
                87<span className="text-gold">%</span>
              </p>
            </div>
            <div className="rounded-lg border border-gold/15 p-3">
              <p className="font-body text-xs text-silver/60">Conversion</p>
              <p className="font-display text-xl font-bold text-paper">
                12.3<span className="text-champagne">%</span>
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Magnifying glass overlay — gold border and icon */}
      <div className="absolute -bottom-6 -left-6 flex h-20 w-20 items-center justify-center rounded-full border-2 border-gold bg-ink shadow-[0_0_24px_rgba(212,168,79,0.25)]">
        <Search className="h-8 w-8 text-gold" strokeWidth={2.5} />
      </div>

      {/* Floating accent ring — champagne gold */}
      <div className="absolute -right-4 top-8 h-12 w-12 rounded-full border-2 border-champagne/50" />

      {/* Very subtle tech-blue dot accent — per brief: used sparingly */}
      <div className="absolute -right-2 top-6 h-2 w-2 rounded-full bg-techblue/60" />
    </div>
  );
}
