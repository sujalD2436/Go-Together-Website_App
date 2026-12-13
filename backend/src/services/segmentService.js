/**
 * Segment-aware seat inventory calculations across ordered ride stopovers.
 * A ride with N stops has N-1 elementary legs: 0, 1, ..., N-2.
 */

function isBookingOccupyingSeats(booking) {
  if (booking.status === 'confirmed') return true;
  if (booking.status === 'pending_approval') {
    if (!booking.approval_expires_at) return true;
    return new Date(booking.approval_expires_at).getTime() > Date.now();
  }
  return false;
}

function computeSegmentAvailableSeats(seatsTotal, bookings, pickupOrder, dropoffOrder) {
  const total = Number(seatsTotal || 0);
  if (dropoffOrder <= pickupOrder) return 0;

  let maxOccupiedOnSegment = 0;
  for (let leg = pickupOrder; leg < dropoffOrder; leg += 1) {
    let legOccupied = 0;
    for (const b of bookings) {
      if (!isBookingOccupyingSeats(b)) continue;
      const bStart = Number(b.pickup_stop_order ?? 0);
      const bEnd = Number(b.dropoff_stop_order ?? 1);
      if (bStart <= leg && leg < bEnd) {
        legOccupied += Number(b.seats || 0);
      }
    }
    if (legOccupied > maxOccupiedOnSegment) {
      maxOccupiedOnSegment = legOccupied;
    }
  }
  return Math.max(0, total - maxOccupiedOnSegment);
}

module.exports = { isBookingOccupyingSeats, computeSegmentAvailableSeats };
