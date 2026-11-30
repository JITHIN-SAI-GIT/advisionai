import { Link } from 'react-router-dom';
import { motion, useReducedMotion, type Variants } from 'framer-motion';
import { ArrowRight } from 'lucide-react';
import { Reveal } from './anim/Reveal';

const EASE = [0.25, 0.1, 0.25, 1] as const;

export function CTASection() {
  const reduce = useReducedMotion();

  const decorativeVariants: Variants = {
    hidden: { opacity: 0, scale: 0.8 },
    visible: { opacity: 1, scale: 1, transition: { duration: 0.5, ease: EASE } },
  };

  return (
    <section id="contact" className="relative overflow-hidden bg-ink px-6 py-24 lg:px-10 lg:py-32" style={{ borderTop: '1px solid rgba(212,168,79,0.15)' }}>
      {/* Decorative shapes */}
      {!reduce && (
        <>
          <motion.div
            className="absolute -right-12 -top-12 h-40 w-40 rounded-full border-4 border-gold/10"
            variants={decorativeVariants}
            initial="hidden"
            whileInView="visible"
            viewport={{ once: true }}
          />
          <motion.div
            className="absolute -bottom-16 left-10 h-48 w-48 rounded-full border-4 border-gold/10"
            variants={decorativeVariants}
            initial="hidden"
            whileInView="visible"
            viewport={{ once: true }}
            transition={{ delay: 0.15 }}
          />
        </>
      )}
      {reduce && (
        <>
          <div className="absolute -right-12 -top-12 h-40 w-40 rounded-full border-4 border-gold/10" />
          <div className="absolute -bottom-16 left-10 h-48 w-48 rounded-full border-4 border-gold/10" />
        </>
      )}

      <div className="relative mx-auto max-w-4xl text-center">
        <Reveal>
          <p className="mb-6 font-display text-xs font-semibold uppercase tracking-[0.25em] text-silver/60">
            Ready to launch smarter?
          </p>
          <h2 className="font-display text-4xl font-bold uppercase leading-[0.95] tracking-tight text-paper sm:text-5xl lg:text-6xl xl:text-7xl">
            The best way to<br />predict the future<br />
            <span style={{ background: 'linear-gradient(135deg, #F2D38A 0%, #D4A84F 60%)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent', backgroundClip: 'text' }}>is to create it.</span>
          </h2>

          <div className="mt-10 flex flex-wrap items-center justify-center gap-4">
            <Link
              to="/analyze"
              className="btn-micro group inline-flex items-center gap-2 rounded-full border-2 border-gold bg-gold px-8 py-4 font-display text-sm font-semibold uppercase tracking-wide text-ink transition-all duration-300 hover:border-champagne hover:bg-champagne hover:shadow-[0_0_24px_rgba(212,168,79,0.35)]"
            >
              Get Started <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              to="/analyze"
              className="btn-micro inline-flex items-center gap-2 rounded-full border-2 border-paper/30 bg-transparent px-8 py-4 font-display text-sm font-semibold uppercase tracking-wide text-paper transition-all duration-300 hover:border-gold/60 hover:shadow-[0_0_16px_rgba(212,168,79,0.15)]"
            >
              Try AdVision AI Now
            </Link>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
