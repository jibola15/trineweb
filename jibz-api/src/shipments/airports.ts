/** Names for airports Trine's shipments commonly pass through. Unknown codes are shown as they are. */
const AIRPORTS: Record<string, string> = {
  LOS: "Lagos", ABV: "Abuja", PHC: "Port Harcourt", KAN: "Kano", ACC: "Accra", NBO: "Nairobi", ADD: "Addis Ababa",
  JNB: "Johannesburg", CPT: "Cape Town", CAI: "Cairo", CMN: "Casablanca", DKR: "Dakar", ABJ: "Abidjan", KGL: "Kigali",
  EBB: "Entebbe", DAR: "Dar es Salaam", LHR: "London Heathrow", LGW: "London Gatwick", STN: "London Stansted",
  MAN: "Manchester", BHX: "Birmingham", EMA: "East Midlands", IST: "Istanbul", SAW: "Istanbul Sabiha Gökçen",
  DOH: "Doha", DXB: "Dubai", DWC: "Dubai World Central", AUH: "Abu Dhabi", JED: "Jeddah", RUH: "Riyadh", FRA: "Frankfurt",
  MUC: "Munich", CDG: "Paris Charles de Gaulle", AMS: "Amsterdam", BRU: "Brussels", LGG: "Liège", LUX: "Luxembourg",
  MAD: "Madrid", MXP: "Milan Malpensa", FCO: "Rome", ZRH: "Zurich", VIE: "Vienna", JFK: "New York JFK", EWR: "Newark",
  ORD: "Chicago O'Hare", ATL: "Atlanta", IAH: "Houston", MIA: "Miami", LAX: "Los Angeles", YYZ: "Toronto",
  HKG: "Hong Kong", PVG: "Shanghai Pudong", CAN: "Guangzhou", SZX: "Shenzhen", PEK: "Beijing", ICN: "Seoul Incheon",
  NRT: "Tokyo Narita", SIN: "Singapore", KUL: "Kuala Lumpur", BKK: "Bangkok", BOM: "Mumbai", DEL: "Delhi",
};

export const airportName = (code: string) => (AIRPORTS[code] ? `${AIRPORTS[code]} (${code})` : code);
