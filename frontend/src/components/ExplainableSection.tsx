import { motion, useReducedMotion, type Variants } from 'framer-motion';
import { Sparkles, Lightbulb, Wand2 } from 'lucide-react';
import { OutlineNumber } from './OutlineNumber';
import { Reveal, NumeralReveal } from './anim/Reveal';

const EASE = [0.25, 0.1, 0.25, 1] as const;

export function ExplainableSection() {
  const features = [
    {
      icon: Sparkles,
      color: 'coral' as const,
      title: 'SHAP Explanations',
      description:
        'Shapley Additive exPlanations attribute each feature\'s contribution to a prediction — see exactly which creative elements drive or hurt performance.',
      tag: 'Feature attribution',
    },
    {
      icon: Lightbulb,
      color: 'mustard' as const,
      title: 'LIME Explanations',
      description:
        'Local Interpretable Model-agnostic Explanations build a simple surrogate around each prediction, giving you human-readable insight at the individual ad level.',
      tag: 'Local interpretation',
    },
    {
      icon: Wand2,
      color: 'mint' as const,
      title: 'AI Recommendations',
      description:
        'Actionable suggestions generated from explanation signals — tweak your headline, swap the hero image, adjust audience targeting for maximum lift.',
      tag: 'Optimization guidance',
    },
  ];

  const colorMap = {
    coral: { bg: 'bg-coral', text: 'text-coral', ring: 'ring-coral' },
    mustard: { bg: 'bg-mustard', text: 'text-mustard', ring: 'ring-mustard' },
    mint: { bg: 'bg-mint', text: 'text-mint', ring: 'ring-mint' },
  };

  const reduce = useReducedMotion();

  const gridContainer: Variants = {
    hidden: {},
    visible: { transition: { staggerChildren: reduce ? 0 : 0.15, delayChildren: 0.1 } },
  };

  const gridItem: Variants = {
    hidden: { opacity: 0, y: 40 },
    visible: { opacity: 1, y: 0, transition: { duration: 0.45, ease: EASE } },
  };

  return (
    <section className="relative overflow-hidden bg-paper px-6 py-24 lg:px-10 lg:py-32">
      <NumeralReveal className="pointer-events-none absolute -top-6 left-6 text-[180px] lg:text-[260px] opacity-[0.06]">
        <OutlineNumber className="text-[180px] lg:text-[260px]">04</OutlineNumber>
      </NumeralReveal>

      <div className="mx-auto max-w-7xl">
        <Reveal>
          <div className="max-w-3xl">
            <div className="mb-6 flex items-center gap-3">
              <span className="h-2 w-2 rounded-full bg-mustard" />
              <span className="font-display text-xs font-semibold uppercase tracking-[0.25em] text-ink/50">
                Explainable by design
              </span>
            </div>
            <h2 className="font-display text-4xl font-bold uppercase leading-[0.95] tracking-tight text-ink sm:text-5xl lg:text-6xl">
              Black box?<br />Not here.
            </h2>
            <p className="mt-6 max-w-xl font-body text-base leading-relaxed text-ink/60 lg:text-lg">
              Every prediction comes with a full explanation. Understand which creative choices matter,
              why a forecast landed where it did, and what to change — no guesswork, no blind trust.
            </p>
          </div>
        </Reveal>

        {reduce ? (
          <div className="mt-16 grid gap-6 md:grid-cols-3">
            {features.map((f) => {
              const c = colorMap[f.color];
              return (
                <div key={f.title} className="group relative rounded-2xl border-2 border-ink bg-white p-8">
                  <div className={`flex h-14 w-14 items-center justify-center rounded-full ${c.bg}`}>
                    <f.icon className="h-7 w-7 text-ink" strokeWidth={1.8} />
                  </div>
                  <h3 className="mt-6 font-display text-xl font-bold uppercase tracking-tight text-ink">{f.title}</h3>
                  <p className="mt-3 font-body text-sm leading-relaxed text-ink/50">{f.description}</p>
                  <div className="mt-6">
                    <span className={`inline-block rounded-full border-2 ${c.text} border-current px-3 py-1 font-display text-xs font-semibold uppercase tracking-wide`}>{f.tag}</span>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <motion.div
            className="mt-16 grid gap-6 md:grid-cols-3"
            variants={gridContainer}
            initial="hidden"
            whileInView="visible"
            viewport={{ once: true, margin: '0px 0px -10% 0px' }}
          >
            {features.map((f) => {
              const c = colorMap[f.color];
              return (
                <motion.div
                  key={f.title}
                  className="group relative rounded-2xl border-2 border-ink bg-white p-8 transition-transform duration-200 hover:-translate-y-1"
                  variants={gridItem}
                >
                  <div className={`flex h-14 w-14 items-center justify-center rounded-full ${c.bg}`}>
                    <f.icon className="h-7 w-7 text-ink" strokeWidth={1.8} />
                  </div>
                  <h3 className="mt-6 font-display text-xl font-bold uppercase tracking-tight text-ink">{f.title}</h3>
                  <p className="mt-3 font-body text-sm leading-relaxed text-ink/50">{f.description}</p>
                  <div className="mt-6">
                    <span className={`inline-block rounded-full border-2 ${c.text} border-current px-3 py-1 font-display text-xs font-semibold uppercase tracking-wide`}>{f.tag}</span>
                  </div>
                </motion.div>
              );
            })}
          </motion.div>
        )}
      </div>
    </section>
  );
}
