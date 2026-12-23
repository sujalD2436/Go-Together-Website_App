const slides = [
  { brand: 'GoTogether', lead: 'Your next seat', ending: 'is waiting.', image: 'assets/gotogether-route.svg', subtitle: 'Find shared rides, compare routes and travel together.' },
  { brand: 'GoTogether', lead: 'Share the road', ending: 'together.', image: 'assets/gotogether-share.svg', subtitle: 'Publish a ride and connect with travellers going your way.' },
  { brand: 'GoTogether', lead: 'Plan your trip', ending: 'your way.', image: 'assets/gotogether-plan.svg', subtitle: 'Explore pickup points and destinations before choosing a ride.' },
];

export function initHeroSlideshow() {
  const hero = document.getElementById('homeHero');
  if (!hero) return;
  const title = document.getElementById('home-title');
  const brand = document.getElementById('heroBrand');
  const subtitle = document.getElementById('heroSubtitle');
  const image = /** @type {HTMLImageElement | null} */ (document.getElementById('heroIllustration'));
  const position = document.getElementById('heroPosition');
  const pause = document.getElementById('heroPause');
  let index = 0;
  let paused = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function showSlide(next) {
    index = (next + slides.length) % slides.length;
    const slide = slides[index];
    title.replaceChildren(document.createTextNode(slide.lead), document.createElement('br'), document.createElement('em'));
    title.lastElementChild.textContent = slide.ending;
    brand.textContent = slide.brand;
    subtitle.textContent = slide.subtitle;
    image.src = slide.image;
    position.textContent = (index + 1) + ' / ' + slides.length;
  }
  function updatePause() {
    pause.textContent = paused ? 'Play' : 'Pause';
    pause.setAttribute('aria-label', paused ? 'Play banner slideshow' : 'Pause banner slideshow');
  }
  document.getElementById('heroPrevious').addEventListener('click', () => showSlide(index - 1));
  document.getElementById('heroNext').addEventListener('click', () => showSlide(index + 1));
  pause.addEventListener('click', () => { paused = !paused; updatePause(); });
  window.setInterval(() => {
    if (!paused && !document.hidden && !hero.matches(':hover, :focus-within')) showSlide(index + 1);
  }, 8000);
  updatePause();
}
