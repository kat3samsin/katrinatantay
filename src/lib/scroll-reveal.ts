export function initScrollReveals() {
  if (!('IntersectionObserver' in window) || !('animate' in Element.prototype)) return;

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  if (reducedMotion.matches) return;

  const styles = getComputedStyle(document.documentElement);
  const duration = Number.parseFloat(styles.getPropertyValue('--motion-reveal'));
  const easing = styles.getPropertyValue('--ease-out').trim();
  const animations = new Map<Element, Animation>();

  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;

      const section = entry.target;
      observer.unobserve(section);
      if (reducedMotion.matches || section.contains(document.activeElement)) continue;

      const animation = section.animate([
        { opacity: 0, transform: 'translateY(18px)' },
        { opacity: 1, transform: 'translateY(0)' },
      ], { duration, easing });

      animations.set(section, animation);
      animation.finished.then(
        () => animations.delete(section),
        () => animations.delete(section),
      );
    }
  }, { threshold: 0, rootMargin: '0px 0px -32px 0px' });

  // Leave the initial viewport and restored scroll position undisturbed.
  document.querySelectorAll('[data-scroll-reveal]').forEach((section) => {
    if (section.getBoundingClientRect().top >= window.innerHeight) observer.observe(section);
  });

  document.addEventListener('focusin', (event) => {
    if (!(event.target instanceof Node)) return;
    for (const [section, animation] of animations) {
      if (section.contains(event.target)) animation.cancel();
    }
  });

  const cancelAnimations = () => {
    animations.forEach((animation) => animation.cancel());
    animations.clear();
  };

  reducedMotion.addEventListener('change', () => {
    if (reducedMotion.matches) {
      observer.disconnect();
      cancelAnimations();
    }
  });
  window.addEventListener('beforeprint', cancelAnimations);
}
