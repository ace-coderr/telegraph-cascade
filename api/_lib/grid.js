// SPDX-License-Identifier: Apache-2.0
// The National Electricity Market by state, shared by Footprint and Detonate. The ACT is supplied within the New South
// Wales region. Western Australia and the Northern Territory run separate grids that AEMO's market notices do not cover.
export const GRID_REGIONS = { NSW: "NSW1", ACT: "NSW1", VIC: "VIC1", QLD: "QLD1", SA: "SA1", TAS: "TAS1" };
export const GRID_NAMES = { NSW1: "New South Wales and the ACT", VIC1: "Victoria", QLD1: "Queensland", SA1: "South Australia", TAS1: "Tasmania" };
export const statesIn = (region) => Object.keys(GRID_REGIONS).filter((s) => GRID_REGIONS[s] === region);

// A map position for the region's marker: its capital city. The failure itself is region-wide, not at this point.
const CAPITALS = { NSW1: ["Sydney", -33.8688, 151.2093, "NSW"], VIC1: ["Melbourne", -37.8136, 144.9631, "VIC"], QLD1: ["Brisbane", -27.4698, 153.0251, "QLD"], SA1: ["Adelaide", -34.9285, 138.6007, "SA"], TAS1: ["Hobart", -42.8821, 147.3272, "TAS"] };
export function regionPlace(region) {
  const [city, lat, lon, state] = CAPITALS[region];
  return { city, country: "Australia", lat, lon, region: state, basis: "Marker at the state capital. The simulated loss covers the grid region, not this point." };
}

/** The capital that stands for a region when a miner needs one place. */
export const capitalOf = (region) => ({ city: CAPITALS[region][0], state: CAPITALS[region][3] });

// A state on its own is not a point, so none is drawn: the map shades the state. `closest` is the capital, which is
// where the checks for that state are made.
const CLOSEST = { NSW: "Sydney", ACT: "Canberra", VIC: "Melbourne", QLD: "Brisbane", WA: "Perth", SA: "Adelaide", TAS: "Hobart", NT: "Darwin" };
export const statePlace = (state) => ({ city: null, country: "Australia", lat: null, lon: null, region: state, area: state, closest: CLOSEST[state], basis: "Somewhere in the state you gave. No point is drawn, because the actual location is not known." });

// The towns a person can name (the list in conditions.js), at their town centres. A pin there is the town, not an address.
const TOWN_AT = {
  Sydney: [-33.8688, 151.2093], Newcastle: [-32.9283, 151.7817], Wollongong: [-34.4278, 150.8931], Dubbo: [-32.2569, 148.6011],
  Melbourne: [-37.8136, 144.9631], Geelong: [-38.1499, 144.3617], Ballarat: [-37.5622, 143.8503], Bendigo: [-36.757, 144.2794],
  Brisbane: [-27.4698, 153.0251], Cairns: [-16.9186, 145.7781], Townsville: [-19.259, 146.8169], "Gold Coast": [-28.0167, 153.4], Toowoomba: [-27.5598, 151.9507],
  Perth: [-31.9505, 115.8605], Bunbury: [-33.3271, 115.6414], Albany: [-35.0228, 117.8814], Kalgoorlie: [-30.7489, 121.466],
  Adelaide: [-34.9285, 138.6007], "Mount Gambier": [-37.8284, 140.7804], Hobart: [-42.8821, 147.3272], Launceston: [-41.4332, 147.1441],
  Canberra: [-35.2809, 149.13], Darwin: [-12.4634, 130.8456], "Alice Springs": [-23.698, 133.8807],
};
/** Where "you" are: at the town the person named, or else only somewhere in their state. */
export const townPlace = (state, town) =>
  town && TOWN_AT[town]
    ? { city: town, country: "Australia", lat: TOWN_AT[town][0], lon: TOWN_AT[town][1], region: state, basis: `Drawn at ${town}, the town you named. Your exact address is not known.` }
    : statePlace(state);
export const TOWN_COORDS = TOWN_AT;

// A real, partial loss of supply, kept beside the simulation so that its scale can be compared.
export const OBSERVED_LOSS = {
  region: "SA1",
  statement: "For scale: on 12 November 2026 AEMO reported about 28 MW disconnected in South Australia, 4.68% of the region's demand at the time.",
  evidence: [
    { quote: "AEMO has been advised disconnection of 28MW bulk electrical load.", url: "https://nemweb.com.au/Reports/CURRENT/Market_Notice/NEMITWEB1_MKTNOTICE_20261112.R146290", publisher: "AEMO", publishedAt: "2026-11-12", noticeId: 146290 },
    { quote: null, url: "https://nemweb.com.au/Reports/CURRENT/Market_Notice/NEMITWEB1_MKTNOTICE_20261112.R146292", publisher: "AEMO", publishedAt: "2026-11-12", noticeId: 146292 },
  ],
};
