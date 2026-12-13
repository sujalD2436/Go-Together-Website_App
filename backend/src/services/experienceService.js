const EXPERIENCE_LEVELS = [
  { name: 'Newcomer', rank: 1, minTrips: 0 },
  { name: 'Intermediate', rank: 2, minTrips: 1 },
  { name: 'Experienced', rank: 3, minTrips: 5 },
  { name: 'Ambassador', rank: 4, minTrips: 15 },
];

/**
 * Dynamically calculate BlaBlaCar-style member Experience Level, profile completeness,
 * and verification badge summary from user metrics.
 */
function computeExperience(user, driverProfile = null) {
  const checks = [
    Boolean(user.avatar_url),
    Boolean(user.bio && user.bio.trim().length >= 10),
    Boolean(user.email_verified),
    Boolean(user.phone_verified),
    user.gov_id_status === 'verified',
    Boolean(user.chattiness),
    Boolean(user.date_of_birth),
  ];
  const completeness = Math.round((checks.filter(Boolean).length / checks.length) * 100);
  const trips = Number(user.completed_rides_count || 0);
  const ratingAvg = Number(user.rating_avg || 0);
  const ratingCount = Number(user.rating_count || 0);

  let level = 'Newcomer';
  let nextLevel = 'Intermediate';
  let progressPct = Math.min(95, completeness);

  if (
    trips >= 15 &&
    (ratingCount === 0 || ratingAvg >= 4.5) &&
    user.email_verified &&
    user.phone_verified &&
    user.gov_id_status === 'verified'
  ) {
    level = 'Ambassador';
    nextLevel = null;
    progressPct = 100;
  } else if (
    trips >= 5 &&
    (ratingCount === 0 || ratingAvg >= 4.0) &&
    (user.email_verified || user.phone_verified)
  ) {
    level = 'Experienced';
    nextLevel = 'Ambassador';
    progressPct = Math.min(99, Math.round((trips / 15) * 100));
  } else if (trips >= 1 || completeness >= 70) {
    level = 'Intermediate';
    nextLevel = 'Experienced';
    progressPct = Math.min(99, Math.max(25, Math.round((trips / 5) * 100)));
  }

  return {
    level,
    nextLevel,
    progressPct,
    profileCompleteness: completeness,
    badges: {
      emailVerified: Boolean(user.email_verified),
      phoneVerified: Boolean(user.phone_verified),
      govIdVerified: user.gov_id_status === 'verified',
      govIdStatus: user.gov_id_status || 'none',
      driverLicenseVerified: driverProfile?.verification_status === 'verified',
      driverStatus: driverProfile?.verification_status || 'none',
    },
  };
}

module.exports = { computeExperience, EXPERIENCE_LEVELS };
