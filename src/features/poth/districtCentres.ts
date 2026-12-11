export type DistrictCentre = { name: string; division: string; lat: number; lon: number };

// District town coordinates from OpenStreetMap Nominatim search (Dec 2026); 14 towns corrected by hand.
// Used only to centre the map and to estimate a place district from its position.
// This is not an administrative boundary.
const DISTRICT_TOWNS: readonly (readonly [string, string, number, number])[] = [
  ["Barguna", "Barishal", 22.159, 90.126],
  ["Barishal", "Barishal", 22.701, 90.3535],
  ["Bhola", "Barishal", 22.686, 90.648],
  ["Jhalokati", "Barishal", 22.6426, 90.199],
  ["Patuakhali", "Barishal", 22.359, 90.329],
  ["Pirojpur", "Barishal", 22.579, 89.975],
  ["Bandarban", "Chattogram", 22.195, 92.218],
  ["Brahmanbaria", "Chattogram", 23.957, 91.111],
  ["Chandpur", "Chattogram", 23.226, 90.655],
  ["Chattogram", "Chattogram", 22.3338, 91.8344],
  ["Cox's Bazar", "Chattogram", 21.427, 92.005],
  ["Cumilla", "Chattogram", 23.461, 91.1812],
  ["Feni", "Chattogram", 23.016, 91.397],
  ["Khagrachhari", "Chattogram", 23.1078, 91.989],
  ["Lakshmipur", "Chattogram", 22.9445, 90.8276],
  ["Noakhali", "Chattogram", 22.869, 91.099],
  ["Rangamati", "Chattogram", 22.6509, 92.1814],
  ["Dhaka", "Dhaka", 23.7644, 90.389],
  ["Faridpur", "Dhaka", 23.604, 89.8416],
  ["Gazipur", "Dhaka", 23.9997, 90.4184],
  ["Gopalganj", "Dhaka", 23.005, 89.8303],
  ["Kishoreganj", "Dhaka", 24.434, 90.7857],
  ["Madaripur", "Dhaka", 23.1675, 90.2047],
  ["Manikganj", "Dhaka", 23.861, 90.004],
  ["Munshiganj", "Dhaka", 23.5484, 90.535],
  ["Narayanganj", "Dhaka", 23.6237, 90.4988],
  ["Narsingdi", "Dhaka", 23.9197, 90.7153],
  ["Rajbari", "Dhaka", 23.7595, 89.647],
  ["Shariatpur", "Dhaka", 23.2133, 90.3481],
  ["Tangail", "Dhaka", 24.2507, 89.9151],
  ["Bagerhat", "Khulna", 22.6555, 89.7942],
  ["Chuadanga", "Khulna", 23.6437, 88.8464],
  ["Jashore", "Khulna", 23.1665, 89.2094],
  ["Jhenaidah", "Khulna", 23.5447, 89.1732],
  ["Khulna", "Khulna", 22.8172, 89.5638],
  ["Kushtia", "Khulna", 23.8988, 89.1296],
  ["Magura", "Khulna", 23.4881, 89.4202],
  ["Meherpur", "Khulna", 23.7818, 88.6369],
  ["Narail", "Khulna", 23.175, 89.505],
  ["Satkhira", "Khulna", 22.7167, 89.075],
  ["Jamalpur", "Mymensingh", 24.9256, 89.9437],
  ["Mymensingh", "Mymensingh", 24.7482, 90.4099],
  ["Netrokona", "Mymensingh", 24.8846, 90.7328],
  ["Sherpur", "Mymensingh", 25.0228, 90.015],
  ["Bogura", "Rajshahi", 24.8501, 89.3728],
  ["Joypurhat", "Rajshahi", 25.1111, 88.9884],
  ["Naogaon", "Rajshahi", 24.8073, 88.9445],
  ["Natore", "Rajshahi", 24.4132, 88.9867],
  ["Chapainawabganj", "Rajshahi", 24.5954, 88.2708],
  ["Pabna", "Rajshahi", 24.0068, 89.2448],
  ["Rajshahi", "Rajshahi", 24.3745, 88.6042],
  ["Sirajganj", "Rajshahi", 24.4572, 89.7057],
  ["Dinajpur", "Rangpur", 25.6261, 88.6346],
  ["Gaibandha", "Rangpur", 25.3315, 89.5481],
  ["Kurigram", "Rangpur", 25.813, 89.6431],
  ["Lalmonirhat", "Rangpur", 25.9164, 89.4461],
  ["Nilphamari", "Rangpur", 25.9294, 88.8585],
  ["Panchagarh", "Rangpur", 26.341, 88.554],
  ["Rangpur", "Rangpur", 25.746, 89.251],
  ["Thakurgaon", "Rangpur", 26.0326, 88.4628],
  ["Habiganj", "Sylhet", 24.3875, 91.412],
  ["Moulvibazar", "Sylhet", 24.4881, 91.763],
  ["Sunamganj", "Sylhet", 25.0671, 91.3986],
  ["Sylhet", "Sylhet", 24.8992, 91.8685],
];

export const districtCentres: readonly DistrictCentre[] = DISTRICT_TOWNS
  .map(([name, division, lat, lon]) => ({ name, division, lat, lon }));

const MAX_ESTIMATE_KM = 70;

function distanceKm(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h));
}

/**
 * Nearest district town to a map position. An estimate for filtering only:
 * places near a district border can land in the neighbouring district.
 */
export function nearestDistrict(point: { lat: number; lon: number }): string | null {
  let best: { name: string; km: number } | null = null;
  for (const centre of districtCentres) {
    const km = distanceKm(point, centre);
    if (!best || km < best.km) best = { name: centre.name, km };
  }
  return best && best.km <= MAX_ESTIMATE_KM ? best.name : null;
}

/** Map centre for a chosen district (its main town). Divisions use their namesake district town. */
export function centreFor(name: string): { name: string; lat: number; lon: number } | null {
  const centre = districtCentres.find(item => item.name === name);
  return centre ? { name: centre.name, lat: centre.lat, lon: centre.lon } : null;
}
