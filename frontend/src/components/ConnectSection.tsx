import { motion, useReducedMotion, type Variants } from 'framer-motion';
import { ArrowRight, Users, BarChart3, Globe, TrendingUp } from 'lucide-react';
import { OutlineNumber } from './OutlineNumber';
import { Reveal, NumeralReveal } from './anim/Reveal';

const EASE = [0.25, 0.1, 0.25, 1] as const;

export function ConnectSection() {
  return (
    <section id="how-it-works" className="relative overflow-hidden bg-ink px-6 py-24 lg:px-10 lg:py-32">
      <NumeralReveal className="pointer-events-none absolute -top-6 right-6 text-[180px] lg:text-[260px] opacity-[0.07]">
        <OutlineNumber dark className="text-[180px] lg:text-[260px]">03</OutlineNumber>
      </NumeralReveal>

      <div className="mx-auto grid max-w-7xl items-center gap-16 lg:grid-cols-2">
        {/* Left: copy */}
        <div className="relative z-10 order-2 lg:order-1">
          <Reveal>
            <div className="mb-6 flex items-center gap-3">
              <span className="h-2 w-2 rounded-full bg-mint" />
              <span className="font-display text-xs font-semibold uppercase tracking-[0.25em] text-mint">
                Easy to connect
              </span>
            </div>
            <h2 className="font-display text-4xl font-bold uppercase leading-[0.95] tracking-tight text-paper sm:text-5xl lg:text-6xl">
              Plug in your<br />creative &<br />
              <span className="text-mint">audience data</span>
            </h2>
            <p className="mt-6 max-w-md font-body text-base leading-relaxed text-paper/60 lg:text-lg">
              AdVision ingests creative assets — images, copy, video — alongside audience demographics
              and placement context. No SDK installation, no complex pipeline. Upload and predict in
              minutes.
            </p>

            <div className="mt-8 space-y-3">
              {[
                'Connect creative assets & audience segments',
                'Automatic feature extraction via multimodal models',
                'Instant pre-launch performance forecast',
              ].map((item, i) => (
                <Reveal key={item} delay={0.1 + i * 0.1}>
                  <div className="flex items-center gap-3">
                    <span className="flex h-6 w-6 items-center justify-center rounded-full border-2 border-mint">
                      <ArrowRight className="h-3 w-3 text-mint" />
                    </span>
                    <span className="font-body text-sm text-paper/70">{item}</span>
                  </div>
                </Reveal>
              ))}
            </div>
          </Reveal>
        </div>

        {/* Right: phone + stacked cards mockup */}
        <div className="relative order-1 flex items-center justify-center lg:order-2">
          <PhoneMockup />
        </div>
      </div>
    </section>
  );
}

function PhoneMockup() {
  const reduce = useReducedMotion();

  const container: Variants = {
    hidden: {},
    visible: {
      transition: { staggerChildren: reduce ? 0 : 0.15, delayChildren: 0.1 },
    },
  };

  // Cards animate in from different directions — dealt into place
  const bgCardLeft: Variants = {
    hidden: { opacity: 0, x: -60, y: 10, rotate: -12 },
    visible: { opacity: 1, x: 0, y: 0, rotate: -6, transition: { duration: 0.5, ease: EASE } },
  };

  const bgCardRight: Variants = {
    hidden: { opacity: 0, x: 60, y: 10, rotate: 12 },
    visible: { opacity: 1, x: 0, y: 0, rotate: 6, transition: { duration: 0.5, ease: EASE } },
  };

  const phoneCard: Variants = {
    hidden: { opacity: 0, y: 50 },
    visible: { opacity: 1, y: 0, transition: { duration: 0.5, ease: EASE } },
  };

  if (reduce) {
    return (
      <div className="relative w-full max-w-sm">
        <div className="absolute -right-6 top-8 w-56 rotate-6 rounded-xl border-2 border-paper/10 bg-white/[0.02] p-4 hidden sm:block">
          <div className="flex items-center gap-2">
            <Globe className="h-4 w-4 text-mustard" />
            <span className="font-display text-xs font-semibold uppercase text-paper/60">Site Analysis</span>
          </div>
          <div className="mt-3 flex items-end gap-1" style={{ height: '40px' }}>
            {[30, 45, 35, 60, 50, 75].map((h, i) => (
              <div key={i} className="flex-1 rounded-t bg-mustard/40" style={{ height: `${h}px` }} />
            ))}
          </div>
          <p className="mt-2 font-display text-lg font-bold text-paper/70">2.4k<span className="text-mustard text-xs"> visits</span></p>
        </div>
        <div className="absolute -left-6 top-4 -rotate-6 w-52 rounded-xl border-2 border-paper/10 bg-white/[0.02] p-4 hidden sm:block">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-coral" />
            <span className="font-display text-xs font-semibold uppercase text-paper/60">Visitor Analysis</span>
          </div>
          <div className="mt-3 flex gap-2">
            {[40, 65, 35, 80].map((h, i) => (
              <div key={i} className="flex-1 rounded-full bg-coral/40" style={{ height: `${h}px` }} />
            ))}
          </div>
          <p className="mt-2 font-display text-lg font-bold text-paper/70">1.8k<span className="text-coral text-xs"> users</span></p>
        </div>
        <div className="relative mx-auto w-64 rounded-[2.5rem] border-2 border-paper/30 bg-ink p-3">
          <div className="absolute left-1/2 top-3 h-5 w-20 -translate-x-1/2 rounded-full bg-paper/10" />
          <div className="rounded-[2rem] bg-paper p-4 pt-10">
            <div className="flex items-center justify-between">
              <div>
                <p className="font-body text-xs text-ink/40">Analytics</p>
                <p className="font-display text-sm font-bold text-ink">Overview</p>
              </div>
              <BarChart3 className="h-5 w-5 text-coral" />
            </div>
            <div className="mt-4 rounded-xl border border-ink/10 bg-white p-3">
              <p className="font-body text-xs text-ink/40">Followers</p>
              <p className="font-display text-2xl font-bold text-ink">48.2k</p>
              <div className="mt-2 flex items-center gap-1">
                <TrendingUp className="h-3 w-3 text-mint" />
                <span className="font-display text-xs font-semibold text-mint">+12.4%</span>
              </div>
            </div>
            <div className="mt-3 rounded-xl border border-ink/10 bg-white p-3">
              <p className="font-body text-xs text-ink/40">Engagement</p>
              <div className="relative mt-2" style={{ height: '80px' }}>
                <svg viewBox="0 0 200 80" className="w-full h-full" preserveAspectRatio="none">
                  <polyline points="0,60 33,45 66,52 100,30 133,38 166,18 200,22" fill="none" stroke="#F4805A" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                  <polyline points="0,60 33,45 66,52 100,30 133,38 166,18 200,22 200,80 0,80" fill="#F4805A" fillOpacity="0.1" />
                </svg>
              </div>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <div className="rounded-lg border border-ink/10 p-2">
                <p className="font-body text-[10px] text-ink/40">Reach</p>
                <p className="font-display text-sm font-bold text-ink">92k</p>
              </div>
              <div className="rounded-lg border border-ink/10 p-2">
                <p className="font-body text-[10px] text-ink/40">CTR</p>
                <p className="font-display text-sm font-bold text-mint">4.7%</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <motion.div
      className="relative w-full max-w-sm"
      variants={container}
      initial="hidden"
      whileInView="visible"
      viewport={{ once: true, margin: '0px 0px -10% 0px' }}
    >
      {/* Background card 2 — Site Analysis */}
      <motion.div
        className="absolute -right-6 top-8 w-56 rounded-xl border-2 border-paper/10 bg-white/[0.02] p-4 hidden sm:block"
        variants={bgCardRight}
      >
        <div className="flex items-center gap-2">
          <Globe className="h-4 w-4 text-mustard" />
          <span className="font-display text-xs font-semibold uppercase text-paper/60">Site Analysis</span>
        </div>
        <div className="mt-3 flex items-end gap-1" style={{ height: '40px' }}>
          {[30, 45, 35, 60, 50, 75].map((h, i) => (
            <div key={i} className="flex-1 rounded-t bg-mustard/40" style={{ height: `${h}px` }} />
          ))}
        </div>
        <p className="mt-2 font-display text-lg font-bold text-paper/70">2.4k<span className="text-mustard text-xs"> visits</span></p>
      </motion.div>

      {/* Background card 1 — Visitor Analysis */}
      <motion.div
        className="absolute -left-6 top-4 w-52 rounded-xl border-2 border-paper/10 bg-white/[0.02] p-4 hidden sm:block"
        variants={bgCardLeft}
      >
        <div className="flex items-center gap-2">
          <Users className="h-4 w-4 text-coral" />
          <span className="font-display text-xs font-semibold uppercase text-paper/60">Visitor Analysis</span>
        </div>
        <div className="mt-3 flex gap-2">
          {[40, 65, 35, 80].map((h, i) => (
            <div key={i} className="flex-1 rounded-full bg-coral/40" style={{ height: `${h}px` }} />
          ))}
        </div>
        <p className="mt-2 font-display text-lg font-bold text-paper/70">1.8k<span className="text-coral text-xs"> users</span></p>
      </motion.div>

      {/* Phone frame */}
      <motion.div
        className="relative mx-auto w-64 rounded-[2.5rem] border-2 border-paper/30 bg-ink p-3"
        variants={phoneCard}
      >
        <div className="absolute left-1/2 top-3 h-5 w-20 -translate-x-1/2 rounded-full bg-paper/10" />
        <div className="rounded-[2rem] bg-paper p-4 pt-10">
          <div className="flex items-center justify-between">
            <div>
              <p className="font-body text-xs text-ink/40">Analytics</p>
              <p className="font-display text-sm font-bold text-ink">Overview</p>
            </div>
            <BarChart3 className="h-5 w-5 text-coral" />
          </div>
          <div className="mt-4 rounded-xl border border-ink/10 bg-white p-3">
            <p className="font-body text-xs text-ink/40">Followers</p>
            <p className="font-display text-2xl font-bold text-ink">48.2k</p>
            <div className="mt-2 flex items-center gap-1">
              <TrendingUp className="h-3 w-3 text-mint" />
              <span className="font-display text-xs font-semibold text-mint">+12.4%</span>
            </div>
          </div>
          <div className="mt-3 rounded-xl border border-ink/10 bg-white p-3">
            <p className="font-body text-xs text-ink/40">Engagement</p>
            <div className="relative mt-2" style={{ height: '80px' }}>
              <svg viewBox="0 0 200 80" className="w-full h-full" preserveAspectRatio="none">
                <polyline points="0,60 33,45 66,52 100,30 133,38 166,18 200,22" fill="none" stroke="#F4805A" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                <polyline points="0,60 33,45 66,52 100,30 133,38 166,18 200,22 200,80 0,80" fill="#F4805A" fillOpacity="0.1" />
              </svg>
            </div>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <div className="rounded-lg border border-ink/10 p-2">
              <p className="font-body text-[10px] text-ink/40">Reach</p>
              <p className="font-display text-sm font-bold text-ink">92k</p>
            </div>
            <div className="rounded-lg border border-ink/10 p-2">
              <p className="font-body text-[10px] text-ink/40">CTR</p>
              <p className="font-display text-sm font-bold text-mint">4.7%</p>
            </div>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
}
