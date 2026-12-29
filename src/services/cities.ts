import type { Region } from '../config/vehicles';

/**
 * Bundled world cities: name, country, latitude, longitude, time zone. Used for the offline first
 * guess, city search and the distances on road signs.
 */
const RAW = `
Mumbai,IN,19.08,72.88,Asia/Kolkata|Delhi,IN,28.61,77.21,Asia/Kolkata|Bengaluru,IN,12.97,77.59,Asia/Kolkata|Hyderabad,IN,17.39,78.49,Asia/Kolkata
Chennai,IN,13.08,80.27,Asia/Kolkata|Kolkata,IN,22.57,88.36,Asia/Kolkata|Pune,IN,18.52,73.86,Asia/Kolkata|Ahmedabad,IN,23.02,72.57,Asia/Kolkata
Jaipur,IN,26.91,75.79,Asia/Kolkata|Lucknow,IN,26.85,80.95,Asia/Kolkata|Surat,IN,21.17,72.83,Asia/Kolkata|Kanpur,IN,26.45,80.33,Asia/Kolkata
Nagpur,IN,21.15,79.09,Asia/Kolkata|Indore,IN,22.72,75.86,Asia/Kolkata|Bhopal,IN,23.26,77.41,Asia/Kolkata|Patna,IN,25.59,85.14,Asia/Kolkata
Chandigarh,IN,30.73,76.78,Asia/Kolkata|Kochi,IN,9.93,76.27,Asia/Kolkata|Goa,IN,15.49,73.83,Asia/Kolkata|Guwahati,IN,26.14,91.74,Asia/Kolkata
Visakhapatnam,IN,17.69,83.22,Asia/Kolkata|Coimbatore,IN,11.02,76.96,Asia/Kolkata|Agra,IN,27.18,78.01,Asia/Kolkata|Varanasi,IN,25.32,82.97,Asia/Kolkata
Srinagar,IN,34.08,74.8,Asia/Kolkata|Dehradun,IN,30.32,78.03,Asia/Kolkata|Nashik,IN,20.0,73.79,Asia/Kolkata|Vadodara,IN,22.31,73.18,Asia/Kolkata
Ranchi,IN,23.34,85.31,Asia/Kolkata|Raipur,IN,21.25,81.63,Asia/Kolkata|Bhubaneswar,IN,20.3,85.82,Asia/Kolkata|Mysuru,IN,12.3,76.64,Asia/Kolkata
Rajkot,IN,22.3,70.8,Asia/Kolkata|Jodhpur,IN,26.24,73.02,Asia/Kolkata|Udaipur,IN,24.59,73.71,Asia/Kolkata|Kota,IN,25.21,75.86,Asia/Kolkata
Amritsar,IN,31.63,74.87,Asia/Kolkata|Ludhiana,IN,30.9,75.86,Asia/Kolkata|Jalandhar,IN,31.33,75.58,Asia/Kolkata|Shimla,IN,31.1,77.17,Asia/Kolkata
Jammu,IN,32.73,74.86,Asia/Kolkata|Leh,IN,34.15,77.58,Asia/Kolkata|Meerut,IN,28.98,77.71,Asia/Kolkata|Bareilly,IN,28.37,79.43,Asia/Kolkata
Gwalior,IN,26.22,78.18,Asia/Kolkata|Jabalpur,IN,23.18,79.99,Asia/Kolkata|Prayagraj,IN,25.44,81.85,Asia/Kolkata|Gorakhpur,IN,26.76,83.37,Asia/Kolkata
Jamshedpur,IN,22.8,86.2,Asia/Kolkata|Dhanbad,IN,23.8,86.43,Asia/Kolkata|Siliguri,IN,26.73,88.4,Asia/Kolkata|Agartala,IN,23.83,91.29,Asia/Kolkata
Shillong,IN,25.58,91.89,Asia/Kolkata|Imphal,IN,24.82,93.94,Asia/Kolkata|Kolhapur,IN,16.7,74.24,Asia/Kolkata|Solapur,IN,17.66,75.91,Asia/Kolkata
Vijayawada,IN,16.51,80.65,Asia/Kolkata|Tirupati,IN,13.63,79.42,Asia/Kolkata|Warangal,IN,17.97,79.59,Asia/Kolkata|Mangaluru,IN,12.91,74.86,Asia/Kolkata
Hubballi,IN,15.36,75.12,Asia/Kolkata|Madurai,IN,9.93,78.12,Asia/Kolkata|Tiruchirappalli,IN,10.79,78.7,Asia/Kolkata|Puducherry,IN,11.94,79.81,Asia/Kolkata
Thiruvananthapuram,IN,8.52,76.94,Asia/Kolkata|Kozhikode,IN,11.26,75.78,Asia/Kolkata
Gulmarg,IN,34.05,74.38,Asia/Kolkata|Sonamarg,IN,34.3,75.29,Asia/Kolkata|Pahalgam,IN,34.01,75.32,Asia/Kolkata|Anantnag,IN,33.73,75.15,Asia/Kolkata
Baramulla,IN,34.2,74.34,Asia/Kolkata|Ganderbal,IN,34.23,74.78,Asia/Kolkata|Kupwara,IN,34.53,74.26,Asia/Kolkata|Qazigund,IN,33.59,75.16,Asia/Kolkata
Banihal,IN,33.44,75.19,Asia/Kolkata|Drass,IN,34.43,75.76,Asia/Kolkata|Kargil,IN,34.56,76.13,Asia/Kolkata|Udhampur,IN,32.92,75.13,Asia/Kolkata
Katra,IN,32.99,74.93,Asia/Kolkata|Manali,IN,32.24,77.19,Asia/Kolkata|Kullu,IN,31.96,77.11,Asia/Kolkata|Dharamshala,IN,32.22,76.32,Asia/Kolkata
Mandi,IN,31.71,76.93,Asia/Kolkata|Keylong,IN,32.57,77.03,Asia/Kolkata|Nainital,IN,29.38,79.46,Asia/Kolkata|Mussoorie,IN,30.46,78.07,Asia/Kolkata
Rishikesh,IN,30.09,78.27,Asia/Kolkata|Haridwar,IN,29.95,78.16,Asia/Kolkata|Joshimath,IN,30.55,79.57,Asia/Kolkata|Gangtok,IN,27.33,88.61,Asia/Kolkata
Darjeeling,IN,27.04,88.26,Asia/Kolkata|Tawang,IN,27.59,91.86,Asia/Kolkata
Karachi,PK,24.86,67.0,Asia/Karachi|Lahore,PK,31.55,74.34,Asia/Karachi|Islamabad,PK,33.68,73.05,Asia/Karachi|Dhaka,BD,23.81,90.41,Asia/Dhaka
Chittagong,BD,22.36,91.78,Asia/Dhaka|Colombo,LK,6.93,79.85,Asia/Colombo|Kathmandu,NP,27.72,85.32,Asia/Kathmandu|Thimphu,BT,27.47,89.64,Asia/Thimphu
Male,MV,4.18,73.51,Indian/Maldives|Kabul,AF,34.56,69.21,Asia/Kabul|Tehran,IR,35.69,51.39,Asia/Tehran|Baghdad,IQ,33.32,44.37,Asia/Baghdad
Dubai,AE,25.2,55.27,Asia/Dubai|Abu Dhabi,AE,24.45,54.38,Asia/Dubai|Doha,QA,25.29,51.53,Asia/Qatar|Riyadh,SA,24.71,46.68,Asia/Riyadh
Jeddah,SA,21.49,39.19,Asia/Riyadh|Kuwait City,KW,29.38,47.98,Asia/Kuwait|Manama,BH,26.23,50.59,Asia/Bahrain|Muscat,OM,23.59,58.41,Asia/Muscat
Amman,JO,31.95,35.93,Asia/Amman|Beirut,LB,33.89,35.5,Asia/Beirut|Jerusalem,IL,31.77,35.22,Asia/Jerusalem|Tel Aviv,IL,32.08,34.78,Asia/Jerusalem
Istanbul,TR,41.01,28.98,Europe/Istanbul|Ankara,TR,39.93,32.86,Europe/Istanbul|Tbilisi,GE,41.72,44.79,Asia/Tbilisi|Baku,AZ,40.41,49.87,Asia/Baku
Yerevan,AM,40.18,44.51,Asia/Yerevan|Tashkent,UZ,41.3,69.24,Asia/Tashkent|Almaty,KZ,43.24,76.89,Asia/Almaty|Bishkek,KG,42.87,74.59,Asia/Bishkek
Tokyo,JP,35.68,139.69,Asia/Tokyo|Yokohama,JP,35.44,139.64,Asia/Tokyo|Osaka,JP,34.69,135.5,Asia/Tokyo|Nagoya,JP,35.18,136.91,Asia/Tokyo
Kyoto,JP,35.01,135.77,Asia/Tokyo|Sapporo,JP,43.06,141.35,Asia/Tokyo|Fukuoka,JP,33.59,130.4,Asia/Tokyo|Seoul,KR,37.57,126.98,Asia/Seoul
Busan,KR,35.18,129.08,Asia/Seoul|Incheon,KR,37.46,126.71,Asia/Seoul|Pyongyang,KP,39.04,125.76,Asia/Pyongyang|Beijing,CN,39.9,116.41,Asia/Shanghai
Shanghai,CN,31.23,121.47,Asia/Shanghai|Guangzhou,CN,23.13,113.26,Asia/Shanghai|Shenzhen,CN,22.54,114.06,Asia/Shanghai|Chengdu,CN,30.57,104.07,Asia/Shanghai
Wuhan,CN,30.59,114.31,Asia/Shanghai|Xi'an,CN,34.34,108.94,Asia/Shanghai|Hangzhou,CN,30.27,120.16,Asia/Shanghai|Chongqing,CN,29.56,106.55,Asia/Shanghai
Harbin,CN,45.8,126.53,Asia/Shanghai|Hong Kong,HK,22.32,114.17,Asia/Hong_Kong|Macau,MO,22.2,113.54,Asia/Macau|Taipei,TW,25.03,121.57,Asia/Taipei
Kaohsiung,TW,22.63,120.3,Asia/Taipei|Ulaanbaatar,MN,47.89,106.91,Asia/Ulaanbaatar|Bangkok,TH,13.76,100.5,Asia/Bangkok|Chiang Mai,TH,18.79,98.99,Asia/Bangkok
Hanoi,VN,21.03,105.85,Asia/Bangkok|Ho Chi Minh City,VN,10.82,106.63,Asia/Ho_Chi_Minh|Phnom Penh,KH,11.56,104.92,Asia/Phnom_Penh|Vientiane,LA,17.98,102.63,Asia/Vientiane
Yangon,MM,16.84,96.17,Asia/Yangon|Kuala Lumpur,MY,3.14,101.69,Asia/Kuala_Lumpur|Penang,MY,5.41,100.33,Asia/Kuala_Lumpur|Singapore,SG,1.35,103.82,Asia/Singapore
Jakarta,ID,-6.21,106.85,Asia/Jakarta|Surabaya,ID,-7.26,112.75,Asia/Jakarta|Bandung,ID,-6.92,107.62,Asia/Jakarta|Denpasar,ID,-8.65,115.22,Asia/Makassar
Medan,ID,3.6,98.67,Asia/Jakarta|Manila,PH,14.6,120.98,Asia/Manila|Cebu,PH,10.32,123.89,Asia/Manila|Bandar Seri Begawan,BN,4.9,114.94,Asia/Brunei
Sydney,AU,-33.87,151.21,Australia/Sydney|Melbourne,AU,-37.81,144.96,Australia/Melbourne|Brisbane,AU,-27.47,153.03,Australia/Brisbane|Perth,AU,-31.95,115.86,Australia/Perth
Adelaide,AU,-34.93,138.6,Australia/Adelaide|Canberra,AU,-35.28,149.13,Australia/Sydney|Hobart,AU,-42.88,147.33,Australia/Hobart|Darwin,AU,-12.46,130.84,Australia/Darwin
Auckland,NZ,-36.85,174.76,Pacific/Auckland|Wellington,NZ,-41.29,174.78,Pacific/Auckland|Christchurch,NZ,-43.53,172.64,Pacific/Auckland|Suva,FJ,-18.14,178.44,Pacific/Fiji
London,GB,51.51,-0.13,Europe/London|Birmingham,GB,52.49,-1.89,Europe/London|Manchester,GB,53.48,-2.24,Europe/London|Leeds,GB,53.8,-1.55,Europe/London
Glasgow,GB,55.86,-4.25,Europe/London|Edinburgh,GB,55.95,-3.19,Europe/London|Bristol,GB,51.45,-2.59,Europe/London|Liverpool,GB,53.41,-2.98,Europe/London
Cardiff,GB,51.48,-3.18,Europe/London|Belfast,GB,54.6,-5.93,Europe/London|Dublin,IE,53.35,-6.26,Europe/Dublin|Cork,IE,51.9,-8.47,Europe/Dublin
Paris,FR,48.86,2.35,Europe/Paris|Marseille,FR,43.3,5.37,Europe/Paris|Lyon,FR,45.76,4.84,Europe/Paris|Toulouse,FR,43.6,1.44,Europe/Paris
Nice,FR,43.7,7.27,Europe/Paris|Bordeaux,FR,44.84,-0.58,Europe/Paris|Lille,FR,50.63,3.06,Europe/Paris|Monaco,MC,43.74,7.42,Europe/Monaco
Berlin,DE,52.52,13.4,Europe/Berlin|Hamburg,DE,53.55,9.99,Europe/Berlin|Munich,DE,48.14,11.58,Europe/Berlin|Cologne,DE,50.94,6.96,Europe/Berlin
Frankfurt,DE,50.11,8.68,Europe/Berlin|Stuttgart,DE,48.78,9.18,Europe/Berlin|Leipzig,DE,51.34,12.37,Europe/Berlin|Amsterdam,NL,52.37,4.9,Europe/Amsterdam
Rotterdam,NL,51.92,4.48,Europe/Amsterdam|Brussels,BE,50.85,4.35,Europe/Brussels|Antwerp,BE,51.22,4.4,Europe/Brussels|Luxembourg,LU,49.61,6.13,Europe/Luxembourg
Zurich,CH,47.37,8.54,Europe/Zurich|Geneva,CH,46.2,6.14,Europe/Zurich|Vienna,AT,48.21,16.37,Europe/Vienna|Salzburg,AT,47.81,13.06,Europe/Vienna
Madrid,ES,40.42,-3.7,Europe/Madrid|Barcelona,ES,41.39,2.17,Europe/Madrid|Valencia,ES,39.47,-0.38,Europe/Madrid|Seville,ES,37.39,-5.98,Europe/Madrid
Lisbon,PT,38.72,-9.14,Europe/Lisbon|Porto,PT,41.15,-8.61,Europe/Lisbon|Rome,IT,41.9,12.5,Europe/Rome|Milan,IT,45.46,9.19,Europe/Rome
Naples,IT,40.85,14.27,Europe/Rome|Turin,IT,45.07,7.69,Europe/Rome|Bologna,IT,44.49,11.34,Europe/Rome|Venice,IT,45.44,12.32,Europe/Rome
Valletta,MT,35.9,14.51,Europe/Malta|Athens,GR,37.98,23.73,Europe/Athens|Thessaloniki,GR,40.64,22.94,Europe/Athens|Nicosia,CY,35.19,33.38,Asia/Nicosia
Copenhagen,DK,55.68,12.57,Europe/Copenhagen|Aarhus,DK,56.16,10.2,Europe/Copenhagen|Oslo,NO,59.91,10.75,Europe/Oslo|Bergen,NO,60.39,5.32,Europe/Oslo
Stockholm,SE,59.33,18.07,Europe/Stockholm|Gothenburg,SE,57.71,11.97,Europe/Stockholm|Malmo,SE,55.6,13.0,Europe/Stockholm|Helsinki,FI,60.17,24.94,Europe/Helsinki
Tampere,FI,61.5,23.76,Europe/Helsinki|Reykjavik,IS,64.15,-21.94,Atlantic/Reykjavik|Tallinn,EE,59.44,24.75,Europe/Tallinn|Riga,LV,56.95,24.11,Europe/Riga
Vilnius,LT,54.69,25.28,Europe/Vilnius|Warsaw,PL,52.23,21.01,Europe/Warsaw|Krakow,PL,50.06,19.94,Europe/Warsaw|Gdansk,PL,54.35,18.65,Europe/Warsaw
Prague,CZ,50.08,14.44,Europe/Prague|Brno,CZ,49.2,16.61,Europe/Prague|Bratislava,SK,48.15,17.11,Europe/Bratislava|Budapest,HU,47.5,19.04,Europe/Budapest
Bucharest,RO,44.43,26.1,Europe/Bucharest|Cluj-Napoca,RO,46.77,23.62,Europe/Bucharest|Sofia,BG,42.7,23.32,Europe/Sofia|Belgrade,RS,44.79,20.45,Europe/Belgrade
Zagreb,HR,45.81,15.98,Europe/Zagreb|Ljubljana,SI,46.06,14.51,Europe/Ljubljana|Sarajevo,BA,43.86,18.41,Europe/Sarajevo|Skopje,MK,42.0,21.43,Europe/Skopje
Tirana,AL,41.33,19.82,Europe/Tirane|Chisinau,MD,47.01,28.86,Europe/Chisinau|Kyiv,UA,50.45,30.52,Europe/Kyiv|Lviv,UA,49.84,24.03,Europe/Kyiv
Odesa,UA,46.48,30.73,Europe/Kyiv|Minsk,BY,53.9,27.57,Europe/Minsk|Moscow,RU,55.76,37.62,Europe/Moscow|Saint Petersburg,RU,59.93,30.34,Europe/Moscow
Kazan,RU,55.8,49.11,Europe/Moscow|Yekaterinburg,RU,56.84,60.61,Asia/Yekaterinburg|Novosibirsk,RU,55.03,82.92,Asia/Novosibirsk|Vladivostok,RU,43.12,131.89,Asia/Vladivostok
Cairo,EG,30.04,31.24,Africa/Cairo|Alexandria,EG,31.2,29.92,Africa/Cairo|Casablanca,MA,33.57,-7.59,Africa/Casablanca|Marrakesh,MA,31.63,-7.98,Africa/Casablanca
Algiers,DZ,36.75,3.06,Africa/Algiers|Tunis,TN,36.81,10.18,Africa/Tunis|Tripoli,LY,32.89,13.19,Africa/Tripoli|Lagos,NG,6.52,3.38,Africa/Lagos
Abuja,NG,9.06,7.49,Africa/Lagos|Accra,GH,5.6,-0.19,Africa/Accra|Abidjan,CI,5.36,-4.01,Africa/Abidjan|Dakar,SN,14.72,-17.47,Africa/Dakar
Nairobi,KE,-1.29,36.82,Africa/Nairobi|Mombasa,KE,-4.04,39.67,Africa/Nairobi|Kampala,UG,0.35,32.58,Africa/Kampala|Dar es Salaam,TZ,-6.79,39.21,Africa/Dar_es_Salaam
Addis Ababa,ET,9.03,38.74,Africa/Addis_Ababa|Khartoum,SD,15.5,32.56,Africa/Khartoum|Kigali,RW,-1.94,30.06,Africa/Kigali|Kinshasa,CD,-4.44,15.27,Africa/Kinshasa
Luanda,AO,-8.84,13.23,Africa/Luanda|Lusaka,ZM,-15.39,28.32,Africa/Lusaka|Harare,ZW,-17.83,31.05,Africa/Harare|Maputo,MZ,-25.97,32.57,Africa/Maputo
Johannesburg,ZA,-26.2,28.05,Africa/Johannesburg|Cape Town,ZA,-33.92,18.42,Africa/Johannesburg|Durban,ZA,-29.86,31.02,Africa/Johannesburg|Pretoria,ZA,-25.75,28.19,Africa/Johannesburg
Port Louis,MU,-20.16,57.5,Indian/Mauritius|Antananarivo,MG,-18.88,47.51,Indian/Antananarivo|New York,US,40.71,-74.01,America/New_York|Boston,US,42.36,-71.06,America/New_York
Philadelphia,US,39.95,-75.17,America/New_York|Washington,US,38.91,-77.04,America/New_York|Atlanta,US,33.75,-84.39,America/New_York|Miami,US,25.76,-80.19,America/New_York
Orlando,US,28.54,-81.38,America/New_York|Detroit,US,42.33,-83.05,America/Detroit|Pittsburgh,US,40.44,-80.0,America/New_York|Charlotte,US,35.23,-80.84,America/New_York
Chicago,US,41.88,-87.63,America/Chicago|Houston,US,29.76,-95.37,America/Chicago|Dallas,US,32.78,-96.8,America/Chicago|Austin,US,30.27,-97.74,America/Chicago
San Antonio,US,29.42,-98.49,America/Chicago|New Orleans,US,29.95,-90.07,America/Chicago|Nashville,US,36.16,-86.78,America/Chicago|Minneapolis,US,44.98,-93.27,America/Chicago
St Louis,US,38.63,-90.2,America/Chicago|Kansas City,US,39.1,-94.58,America/Chicago|Denver,US,39.74,-104.99,America/Denver|Salt Lake City,US,40.76,-111.89,America/Denver
Phoenix,US,33.45,-112.07,America/Phoenix|Las Vegas,US,36.17,-115.14,America/Los_Angeles|Los Angeles,US,34.05,-118.24,America/Los_Angeles|San Diego,US,32.72,-117.16,America/Los_Angeles
San Francisco,US,37.77,-122.42,America/Los_Angeles|Sacramento,US,38.58,-121.49,America/Los_Angeles|Portland,US,45.52,-122.68,America/Los_Angeles|Seattle,US,47.61,-122.33,America/Los_Angeles
Anchorage,US,61.22,-149.9,America/Anchorage|Honolulu,US,21.31,-157.86,Pacific/Honolulu|Toronto,CA,43.65,-79.38,America/Toronto|Montreal,CA,45.5,-73.57,America/Toronto
Ottawa,CA,45.42,-75.7,America/Toronto|Quebec City,CA,46.81,-71.21,America/Toronto|Winnipeg,CA,49.9,-97.14,America/Winnipeg|Calgary,CA,51.04,-114.07,America/Edmonton
Edmonton,CA,53.55,-113.49,America/Edmonton|Vancouver,CA,49.28,-123.12,America/Vancouver|Halifax,CA,44.65,-63.58,America/Halifax|Mexico City,MX,19.43,-99.13,America/Mexico_City
Guadalajara,MX,20.67,-103.35,America/Mexico_City|Monterrey,MX,25.69,-100.32,America/Monterrey|Cancun,MX,21.16,-86.85,America/Cancun|Tijuana,MX,32.51,-117.04,America/Tijuana
Guatemala City,GT,14.63,-90.51,America/Guatemala|San Salvador,SV,13.69,-89.22,America/El_Salvador|San Jose,CR,9.93,-84.08,America/Costa_Rica|Panama City,PA,8.98,-79.52,America/Panama
Havana,CU,23.11,-82.37,America/Havana|Santo Domingo,DO,18.49,-69.93,America/Santo_Domingo|San Juan,PR,18.47,-66.11,America/Puerto_Rico|Kingston,JM,17.97,-76.79,America/Jamaica
Port of Spain,TT,10.65,-61.5,America/Port_of_Spain|Bogota,CO,4.71,-74.07,America/Bogota|Medellin,CO,6.24,-75.58,America/Bogota|Caracas,VE,10.48,-66.9,America/Caracas
Quito,EC,-0.18,-78.47,America/Guayaquil|Lima,PE,-12.05,-77.04,America/Lima|La Paz,BO,-16.49,-68.12,America/La_Paz|Santiago,CL,-33.45,-70.67,America/Santiago
Buenos Aires,AR,-34.6,-58.38,America/Argentina/Buenos_Aires|Cordoba,AR,-31.42,-64.18,America/Argentina/Cordoba|Montevideo,UY,-34.9,-56.16,America/Montevideo|Asuncion,PY,-25.26,-57.58,America/Asuncion
Sao Paulo,BR,-23.55,-46.63,America/Sao_Paulo|Rio de Janeiro,BR,-22.91,-43.17,America/Sao_Paulo|Brasilia,BR,-15.79,-47.88,America/Sao_Paulo|Belo Horizonte,BR,-19.92,-43.94,America/Sao_Paulo
Curitiba,BR,-25.43,-49.27,America/Sao_Paulo|Porto Alegre,BR,-30.03,-51.22,America/Sao_Paulo|Salvador,BR,-12.97,-38.5,America/Bahia|Fortaleza,BR,-3.73,-38.53,America/Fortaleza
Recife,BR,-8.05,-34.88,America/Recife|Manaus,BR,-3.12,-60.02,America/Manaus`;

export interface City {
  name: string;
  country: string;
  lat: number;
  lon: number;
  tz: string;
}

export const CITIES: readonly City[] = RAW.trim()
  .split(/[|\n]/)
  .map((row) => {
    const [name, country, lat, lon, tz] = row.split(',') as [string, string, string, string, string];
    return { name, country, lat: Number(lat), lon: Number(lon), tz };
  });

/** Names browsers still report for zones that have been renamed. */
const LEGACY: Record<string, string> = {
  'Asia/Calcutta': 'Asia/Kolkata', 'Asia/Katmandu': 'Asia/Kathmandu', 'Asia/Dacca': 'Asia/Dhaka', 'Asia/Rangoon': 'Asia/Yangon',
  'Asia/Saigon': 'Asia/Ho_Chi_Minh', 'Asia/Ujung_Pandang': 'Asia/Makassar', 'Asia/Chongqing': 'Asia/Shanghai', 'Asia/Istanbul': 'Europe/Istanbul',
  'Asia/Macao': 'Asia/Macau', 'Asia/Tel_Aviv': 'Asia/Jerusalem', 'Asia/Thimbu': 'Asia/Thimphu', 'Asia/Ulan_Bator': 'Asia/Ulaanbaatar',
  'Europe/Kiev': 'Europe/Kyiv', 'America/Buenos_Aires': 'America/Argentina/Buenos_Aires', 'America/Cordoba': 'America/Argentina/Cordoba',
  'US/Eastern': 'America/New_York', 'US/Central': 'America/Chicago', 'US/Mountain': 'America/Denver', 'US/Pacific': 'America/Los_Angeles',
  'Atlantic/Faeroe': 'Atlantic/Reykjavik', 'Africa/Asmera': 'Africa/Addis_Ababa', 'Africa/Asmara': 'Africa/Addis_Ababa',
  'Asia/Kuching': 'Asia/Kuala_Lumpur', 'Asia/Hebron': 'Asia/Jerusalem', 'Asia/Aden': 'Asia/Riyadh', 'Asia/Urumqi': 'Asia/Shanghai',
};

/** Best guess for a time zone. Falls back to a zone with the same clock, then to London. */
export const cityForZone = (zone: string, offsetMinutes: number): City => {
  const tz = LEGACY[zone] ?? zone;
  const exact = CITIES.find((c) => c.tz === tz);
  if (exact) return exact;
  const lon = -offsetMinutes / 4;
  const region = tz.split('/')[0];
  let best = CITIES.find((c) => c.name === 'London')!;
  let bestScore = Infinity;
  for (const c of CITIES) {
    const score = Math.abs(c.lon - lon) + (c.tz.startsWith(`${region}/`) ? 0 : 60);
    if (score < bestScore) {
      bestScore = score;
      best = c;
    }
  }
  return best;
};

/** Great-circle distance in km. */
export const distanceKm = (a: { lat: number; lon: number }, b: { lat: number; lon: number }): number => {
  const r = Math.PI / 180;
  const h =
    Math.sin(((b.lat - a.lat) * r) / 2) ** 2 +
    Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lon - a.lon) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
};

/** The nearest other cities, skipping the one we are in. */
export const nearestCities = (at: { lat: number; lon: number }, n: number, minKm = 25): { city: City; km: number }[] =>
  CITIES.map((city) => ({ city, km: distanceKm(at, city) }))
    .filter((x) => x.km > minKm)
    .sort((a, b) => a.km - b.km)
    .slice(0, n);

const fold = (s: string): string => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

export const searchCities = (query: string, n = 6): City[] => {
  const q = fold(query);
  if (!q) return [];
  const starts = CITIES.filter((c) => fold(c.name).startsWith(q));
  const rest = CITIES.filter((c) => !starts.includes(c) && fold(c.name).includes(q));
  return [...starts, ...rest].slice(0, n);
};

/** Countries and territories that drive on the left. */
const LEFT = new Set(
  'AU BD BN BT BW CY FJ GB GY HK ID IE IN JM JP KE LK LS MO MT MU MV MW MY MZ NA NP NZ PG PK SC SG SR SZ TH TT TZ UG ZA ZM ZW'.split(' '),
);
/** Where the roads carry rickshaws, painted trucks and yellow number plates. */
const INDIAN = new Set(['IN', 'NP', 'BD', 'LK', 'BT', 'PK']);
export const regionFor = (country: string): Region => (INDIAN.has(country) ? 'india' : 'world');
export const driveSideFor = (country: string): 1 | -1 => (LEFT.has(country) ? -1 : 1);
