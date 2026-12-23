const config = window.GOTOGETHER_ADSENSE;
const region = document.getElementById('guideAd');
const slot = document.getElementById('guideAdSlot');

if (config && /^ca-pub-\d{16}$/.test(config.client) && /^\d+$/.test(config.slot) && region && slot) {
  const ad = document.createElement('ins');
  ad.className = 'adsbygoogle';
  ad.style.display = 'block';
  ad.dataset.adClient = config.client;
  ad.dataset.adSlot = config.slot;
  ad.dataset.adFormat = 'auto';
  ad.dataset.fullWidthResponsive = 'true';
  slot.appendChild(ad);
  region.hidden = false;
  const script = document.createElement('script');
  script.async = true;
  script.crossOrigin = 'anonymous';
  script.src = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=' + encodeURIComponent(config.client);
  script.onerror = () => { region.hidden = true; };
  script.onload = () => {
    try { (window.adsbygoogle = window.adsbygoogle || []).push({}); }
    catch { region.hidden = true; }
  };
  document.head.appendChild(script);
  window.setTimeout(() => {
    if (ad.getAttribute('data-ad-status') !== 'filled') region.hidden = true;
  }, 15000);
}
