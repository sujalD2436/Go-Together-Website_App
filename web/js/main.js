// Keep the web client entry point stable while the existing SPA controller is
// progressively split into the modules in this directory.
import '../app.js?v=20261215';
import { attachAutocomplete } from './map.js';
import { initHeroSlideshow } from './slideshow.js';

initHeroSlideshow();

function copySelectedPlace(input, place) {
  if (input.form?.id === 'rideForm') return;
  const otherForm = /** @type {HTMLFormElement | null} */ (document.getElementById(input.form?.id === 'searchForm' ? 'quickSearchForm' : 'searchForm'));
  const matchingInput = /** @type {HTMLInputElement | null} */ (otherForm?.elements.namedItem(input.name));
  if (!matchingInput) return;
  matchingInput.value = place.name;
  matchingInput.dataset.lat = place.lat;
  matchingInput.dataset.lng = place.lng;
}

document.querySelectorAll('[data-ac]').forEach((input) => {
  attachAutocomplete(input, (place) => copySelectedPlace(input, place));
});
