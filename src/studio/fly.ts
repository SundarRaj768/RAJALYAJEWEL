/**
 * The chosen piece's picture lifts off its card and flies onto the model,
 * fading as it "settles" — then the stage reveals her wearing it.
 * Purely decorative: skipped with reduced motion or when nothing to fly.
 */
export function flyToModel(from: HTMLElement | null | undefined) {
  if (!from || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const stage = document.querySelector<HTMLElement>('[data-testid="studio-model"]');
  if (!stage) return;
  const a = from.getBoundingClientRect();
  const s = stage.getBoundingClientRect();
  if (!a.width || s.bottom < 0 || s.top > window.innerHeight) return;
  const tx = s.left + Number(stage.dataset.safeX ?? s.width / 2);
  const ty = s.top + Number(stage.dataset.safeY ?? s.height / 2);
  const dx = tx - (a.left + a.width / 2);
  const dy = ty - (a.top + a.height / 2);

  const ghost = from.cloneNode(true) as HTMLElement;
  ghost.removeAttribute('id');
  ghost.setAttribute('aria-hidden', 'true');
  Object.assign(ghost.style, {
    position: 'fixed',
    left: `${a.left}px`,
    top: `${a.top}px`,
    width: `${a.width}px`,
    height: `${a.height}px`,
    margin: '0',
    zIndex: '60',
    pointerEvents: 'none',
    borderRadius: '16px',
    objectFit: 'cover',
    boxShadow: '0 24px 60px rgba(0,0,0,0.45), 0 0 0 1px rgba(227,199,138,0.6)',
  });
  document.body.appendChild(ghost);
  const anim = ghost.animate(
    [
      { transform: 'translate(0,0) scale(1)', opacity: 1, filter: 'brightness(1)' },
      { transform: `translate(${dx * 0.55}px, ${dy * 0.55 - 30}px) scale(1.12)`, opacity: 1, filter: 'brightness(1.1)', offset: 0.5 },
      { transform: `translate(${dx}px, ${dy}px) scale(0.3)`, opacity: 0, filter: 'brightness(1.9) blur(3px)' },
    ],
    { duration: 820, easing: 'cubic-bezier(0.45, 0, 0.2, 1)' },
  );
  anim.onfinish = anim.oncancel = () => ghost.remove();
}
