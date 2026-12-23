/**
 * Cost-sharing pricing engine enforcing BlaBlaCar-style non-commercial price caps
 * and proportional segment pricing across stopovers.
 */

const BASE_RATE_PER_KM = 2.6; // INR per seat per km (fuel + toll share)
const MIN_SEAT_PRICE = 30;
const PLATFORM_FEE_RATE = 0.10; // 10% service fee
const MIN_PLATFORM_FEE = 15;
const MAX_PLATFORM_FEE = 180;

function estimatePricing(distanceKm, vehicleCategory = 'four_wheeler') {
  const km = Math.max(10, Number(distanceKm || 50));
  const rate = vehicleCategory === 'two_wheeler' ? 1.2 : BASE_RATE_PER_KM;
  const rawRecommended = km * rate;
  const recommendedPrice = Math.max(MIN_SEAT_PRICE, Math.round(rawRecommended / 10) * 10);
  const minPrice = Math.max(MIN_SEAT_PRICE, Math.round((recommendedPrice * 0.5) / 5) * 5);
  const maxPrice = Math.max(minPrice + 50, Math.round((recommendedPrice * 1.65) / 10) * 10);

  return {
    distanceKm: Number(km.toFixed(1)),
    recommendedPrice,
    minPrice,
    maxPrice,
    fuelEstimate: Math.round(km * 6.5),
    tollEstimate: km > 40 ? Math.round(km * 1.1) : 0,
  };
}

/**
 * Compute proportional cumulative price_from_start for each ordered stop.
 */
function computeStopPrices(stops, totalPricePerSeat) {
  if (!stops || stops.length < 2) return [];
  const totalKm = Math.max(1, Number(stops[stops.length - 1].distanceFromStartKm || 1));
  const fullPrice = Math.max(MIN_SEAT_PRICE, Number(totalPricePerSeat || 0));

  return stops.map((s, idx) => {
    if (idx === 0) return { ...s, priceFromStart: 0 };
    if (idx === stops.length - 1) return { ...s, priceFromStart: fullPrice };
    const ratio = Number(s.distanceFromStartKm || 0) / totalKm;
    const raw = Math.round((fullPrice * ratio) / 5) * 5;
    const clamped = Math.max(MIN_SEAT_PRICE, Math.min(fullPrice - 10, raw));
    return { ...s, priceFromStart: clamped };
  });
}

function segmentSeatPrice(pickupStop, dropoffStop, fallbackRidePrice) {
  const diff = Number(dropoffStop?.price_from_start ?? dropoffStop?.priceFromStart ?? 0) -
               Number(pickupStop?.price_from_start ?? pickupStop?.priceFromStart ?? 0);
  if (diff > 0) return Math.max(MIN_SEAT_PRICE, Math.round(diff));
  return Math.max(MIN_SEAT_PRICE, Math.round(Number(fallbackRidePrice || MIN_SEAT_PRICE)));
}

function calculatePlatformFee(subtotal) {
  const amt = Number(subtotal || 0);
  if (amt <= 0) return 0;
  return Math.min(MAX_PLATFORM_FEE, Math.max(MIN_PLATFORM_FEE, Math.round(amt * PLATFORM_FEE_RATE)));
}

module.exports = {
  estimatePricing,
  computeStopPrices,
  segmentSeatPrice,
  calculatePlatformFee,
  MIN_SEAT_PRICE,
};
