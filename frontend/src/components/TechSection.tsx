import { motion, useReducedMotion, type Variants } from 'framer-motion';
import { ShoppingBag, Store, HeartPulse, GraduationCap, Landmark } from 'lucide-react';
import { OutlineNumber } from './OutlineNumber';
import { Reveal, NumeralReveal } from './anim/Reveal';

const EASE = [0.25, 0.1, 0.25, 1] as const;

export function TechSection() {
  const techStack = [
    'Python', 'TensorFlow', 'PyTorch', 'Scikit-learn',
    'FastAPI', 'Docker', 'Streamlit', 'MySQL', 'MongoDB',
  ];

  const industries = [
    { icon: ShoppingBag, name: 'E-commerce', color: 'coral' as const },
    { icon: Store, name: 'Retail', color: 'mustard' as const },
    { icon: HeartPulse, name: 'Healthcare', color: 'mint' as const },
    { icon: GraduationCap, name: 'Education', color: 'coral' as const },
    { icon: Landmark, name: 'Finance', color: 'mustard' as const },
  ];

  const colorMap = {
    coral: 'bg-coral',
    mustard: 'bg-mustard',
    mint: 'bg-mint',
  };

  const reduce = useReducedMotion();

  const badgeContainer: Variants = {
    hidden: {},
    visible: { transition: { staggerChildren: reduce ? 0 : 0.06, delayChildren: 0.05 } },
  };

  const badgeItem: Variants = {
    hidden: { opacity: 0, y: 20 },
    visible: { opacity: 1, y: 0, transition: { duration: 0.35, ease: EASE } },
  };

  const industryContainer: Variants = {
    hidden: {},
    visible: { transition: { staggerChildren: reduce ? 0 : 0.1, delayChildren: 0.1 } },
  };

  const industryItem: Variants = {
    hidden: { opacity: 0, y: 30 },
    visible: { opacity: 1, y: 0, transition: { duration: 0.4, ease: EASE } },
  };

  return (
    <section id="tech" className="relative overflow-hidden bg-ink px-6 py-24 lg:px-10 lg:py-32">
      <NumeralReveal className="pointer-events-none absolute -top-6 right-6 text-[180px] lg:text-[260px] opacity-[0.07]">
        <OutlineNumber dark className="text-[180px] lg:text-[260px]">05</OutlineNumber>
      </NumeralReveal>

      <div className="mx-auto max-w-7xl">
        <Reveal>
          <div className="max-w-3xl">
            <div className="mb-6 flex items-center gap-3">
              <span className="h-2 w-2 rounded-full bg-mustard" />
              <span className="font-display text-xs font-semibold uppercase tracking-[0.25em] text-mustard">
                Built for scale
              </span>
            </div>
            <h2 className="font-display text-4xl font-bold uppercase leading-[0.95] tracking-tight text-paper sm:text-5xl lg:text-6xl">
              Engineered on a<br />robust stack
            </h2>
          </div>
        </Reveal>

        {/* Tech badges */}
        <Reveal delay={0.1}>
          <div className="mt-12">
            <p className="mb-4 font-display text-xs font-semibold uppercase tracking-[0.2em] text-paper/40">
              Technology stack
            </p>
            <motion.div
              className="flex flex-wrap gap-3"
              variants={badgeContainer}
              initial="hidden"
              whileInView="visible"
              viewport={{ once: true, margin: '0px 0px -10% 0px' }}
            >
              {techStack.map((tech) => (
                <motion.span
                  key={tech}
                  className="tech-badge rounded-full border-2 border-paper/20 px-5 py-2.5 font-display text-sm font-semibold text-paper/80 hover:border-coral hover:text-coral"
                  variants={badgeItem}
                >
                  {tech}
                </motion.span>
              ))}
            </motion.div>
          </div>
        </Reveal>

        {/* Industries */}
        <Reveal delay={0.15}>
          <div className="mt-16">
            <p className="mb-4 font-display text-xs font-semibold uppercase tracking-[0.2em] text-paper/40">
              Industries we serve
            </p>
            <motion.div
              className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5"
              variants={industryContainer}
              initial="hidden"
              whileInView="visible"
              viewport={{ once: true, margin: '0px 0px -10% 0px' }}
            >
              {industries.map((ind) => (
                <motion.div
                  key={ind.name}
                  className="flex flex-col items-center gap-3 rounded-2xl border-2 border-paper/10 bg-white/[0.02] p-6 text-center transition-colors hover:border-paper/30"
                  variants={industryItem}
                >
                  <div className={`flex h-12 w-12 items-center justify-center rounded-full ${colorMap[ind.color]}`}>
                    <ind.icon className="h-6 w-6 text-ink" strokeWidth={1.8} />
                  </div>
                  <span className="font-display text-sm font-semibold uppercase tracking-wide text-paper/80">
                    {ind.name}
                  </span>
                </motion.div>
              ))}
            </motion.div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
