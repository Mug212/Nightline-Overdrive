/** What a place looks like and which words stand on its boards. Data only: no drawing, no browser. */

/** What grows there and what the houses are made of. */
export type Land = 'temperate' | 'india' | 'desert' | 'tropic' | 'himalaya' | 'alpine';

const lands: Record<Exclude<Land, 'temperate' | 'himalaya' | 'alpine'>, string> = {
  india: 'IN NP BD LK BT PK',
  desert: 'AE QA SA KW BH OM JO IL EG IQ IR DZ TN LY SD AF',
  tropic: 'SG MY ID TH PH VN KH LA MM BN MV FJ NG GH CI SN KE UG TZ RW CD MU MG CR PA CU DO PR JM TT SV GT',
};
/** The high Himalaya: boxes of latitude and longitude, from Kashmir to Arunachal. */
const HEIGHTS: [string, south: number, north: number, west: number, east: number][] = [
  ['IN', 32.85, 37, 74, 80], ['IN', 30.85, 33.3, 76.6, 79.5], ['IN', 31.9, 33.3, 75.9, 77], ['IN', 30.4, 31.4, 77.9, 79], ['IN', 29.3, 31.4, 78.35, 81], ['IN', 26.95, 28.2, 88, 88.95], ['IN', 27.1, 29.5, 91.5, 97.4],
  ['NP', 27.45, 30.5, 80, 88.3], ['BT', 26.6, 28.4, 88.7, 92.2], ['PK', 34.1, 37.2, 71.5, 77.5],
];
/** Where the road goes up in hairpins through deep snow: Gulmarg, and Pahalgam with Sonamarg north of it. */
const PASSES: typeof HEIGHTS = [['IN', 33.95, 34.13, 74.24, 74.5], ['IN', 33.93, 34.42, 75.14, 75.62]];
const within = (list: typeof HEIGHTS, country: string, at: { lat: number; lon: number }): boolean => list.some(([c, s, n, w, e]) => c === country && at.lat > s && at.lat < n && at.lon > w && at.lon < e);
/** Without a position only the country decides. */
export const landFor = (country: string, at?: { lat: number; lon: number }): Land => {
  if (at && within(PASSES, country, at)) return 'alpine';
  if (at && within(HEIGHTS, country, at)) return 'himalaya';
  for (const land in lands) if (lands[land as keyof typeof lands].includes(country)) return land as Land;
  return 'temperate';
};

/** Language of the shop signs. In India it changes from state to state. */
export const isHills = (land: Land): boolean => land === 'himalaya' || land === 'alpine';
export const routeFor = (land: Land): 'plain' | 'pass' => (land === 'alpine' ? 'pass' : 'plain');

export type Lang = 'en' | 'hi' | 'mr' | 'bn' | 'ta' | 'te' | 'kn' | 'ml' | 'gu' | 'pa' | 'od' | 'ur' | 'ne' | 'ja' | 'zh' | 'tw' | 'ko' | 'ar' | 'es' | 'fr' | 'de' | 'it' | 'pt' | 'ru' | 'th' | 'tr' | 'vi' | 'id' | 'el' | 'fa';
const SPOKEN: Partial<Record<Lang, string>> = {
  hi: 'IN', bn: 'BD', ur: 'PK', ne: 'NP', ja: 'JP', zh: 'CN', tw: 'TW HK MO', ko: 'KR KP', ar: 'AE QA SA KW BH OM JO LB EG IQ MA DZ TN LY SD',
  es: 'ES MX AR CO CL PE VE EC BO UY PY GT SV CR PA CU DO PR', fr: 'FR MC CI SN CD', de: 'DE AT CH LU', it: 'IT', pt: 'PT BR AO MZ', ru: 'RU BY KZ KG', th: 'TH', tr: 'TR', vi: 'VN', id: 'ID', el: 'GR CY', fa: 'IR',
};

/** Sixteen words, always in this order of colours: see Signs.ts. Common nouns only, never a real shop. */
const WORDS: Record<Lang, string> = {
  en: 'HOTEL,NOODLES,24H,BAR,PHARMACY,CINEMA,KARAOKE,TYRES,DINER,ARCADE,LAUNDRY,PARKING,TAXI,GYM,BOOKS,MARKET',
  hi: 'HOTEL,ढाबा,मिठाई,CHAI,दवाइयाँ,CINEMA,SAREES,TYRES,चाय नाश्ता,MOBILE,XEROX,किराना,TAILORS,GYM,JEWELLERS,JUICE',
  mr: 'HOTEL,वडापाव,मिठाई,CHAI,औषधालय,CINEMA,SAREES,TYRES,चहा नाश्ता,MOBILE,XEROX,किराणा,TAILORS,GYM,JEWELLERS,भोजनालय',
  bn: 'HOTEL,বিরিয়ানি,মিষ্টি,চা,ঔষধ,CINEMA,শাড়ি,TYRES,রেস্তোরাঁ,MOBILE,XEROX,বাজার,TAILORS,GYM,বই,JUICE',
  ta: 'HOTEL,பிரியாணி,இனிப்பு,டீ கடை,மருந்தகம்,CINEMA,SILKS,TYRES,உணவகம்,MOBILE,XEROX,மளிகை,TAILORS,GYM,நகைகள்,JUICE',
  te: 'HOTEL,బిర్యానీ,స్వీట్స్,టీ,మందులు,CINEMA,SILKS,TYRES,టిఫిన్స్,MOBILE,XEROX,కిరాణా,TAILORS,GYM,నగలు,JUICE',
  kn: 'HOTEL,ದೋಸೆ,ಸಿಹಿತಿಂಡಿ,ಕಾಫಿ,ಔಷಧಾಲಯ,CINEMA,SILKS,TYRES,ಉಪಾಹಾರ,MOBILE,XEROX,ದಿನಸಿ,TAILORS,GYM,ಪುಸ್ತಕ,JUICE',
  ml: 'HOTEL,ബിരിയാണി,ബേക്കറി,ചായ,മരുന്ന്,CINEMA,SILKS,TYRES,ഭക്ഷണശാല,MOBILE,XEROX,പലചരക്ക്,TAILORS,GYM,സ്വർണ്ണം,JUICE',
  gu: 'HOTEL,ફાફડા,મીઠાઈ,ચા,દવા,CINEMA,SAREES,TYRES,ભોજનાલય,MOBILE,XEROX,કરિયાણા,TAILORS,GYM,ઝવેરી,JUICE',
  pa: 'HOTEL,ਢਾਬਾ,ਮਿਠਾਈ,ਚਾਹ,ਦਵਾਈਆਂ,CINEMA,SUITS,TYRES,ਲੱਸੀ,MOBILE,XEROX,ਕਰਿਆਨਾ,TAILORS,GYM,JEWELLERS,JUICE',
  od: 'HOTEL,ଭୋଜନାଳୟ,ମିଠା,ଚା,ଔଷଧ,CINEMA,SAREES,TYRES,ଜଳଖିଆ,MOBILE,XEROX,ବଜାର,TAILORS,GYM,ବହି,JUICE',
  ur: 'HOTEL,بریانی,مٹھائی,چائے,دوا خانہ,CINEMA,کپڑا,TYRES,ہوٹل,MOBILE,XEROX,بازار,TAILORS,GYM,کتابیں,JUICE',
  ne: 'HOTEL,मोमो,मिठाई,चिया,औषधि,CINEMA,PASHMINA,TYRES,भोजनालय,MOBILE,XEROX,किराना,TREKKING,GYM,पुस्तक,JUICE',
  ja: 'ホテル,ラーメン,24時間,居酒屋,薬,映画館,カラオケ,タイヤ,食堂,ゲーム,クリーニング,駐車場,タクシー,ジム,本,スーパー',
  zh: '酒店,面馆,24小时,酒吧,药店,电影院,卡拉OK,轮胎,饭店,网吧,洗衣,停车场,出租车,健身,书店,超市',
  tw: '酒店,麵館,24小時,酒吧,藥房,戲院,卡拉OK,輪胎,茶餐廳,遊戲機,洗衣,停車場,的士,健身,書店,超市',
  ko: '호텔,국수,24시,호프,약국,영화관,노래방,타이어,식당,오락실,세탁,주차장,택시,헬스,서점,마트',
  ar: 'فندق,مطعم,24H,مقهى,صيدلية,سينما,شاورما,إطارات,مشويات,جوالات,مغسلة,مواقف,تاكسي,GYM,مكتبة,سوق',
  fa: 'هتل,کباب,24H,کافه,داروخانه,سینما,شیرینی,لاستیک,رستوران,موبایل,خشکشویی,پارکینگ,تاکسی,GYM,کتاب,بازار',
  es: 'HOTEL,TACOS,24H,BAR,FARMACIA,CINE,KARAOKE,LLANTAS,CAFETERÍA,JUEGOS,LAVANDERÍA,PARKING,TAXI,GIMNASIO,LIBROS,MERCADO',
  fr: 'HÔTEL,BISTROT,24H,BAR-TABAC,PHARMACIE,CINÉMA,KARAOKÉ,PNEUS,BRASSERIE,PRESSE,LAVERIE,PARKING,TAXI,BOULANGERIE,LIBRAIRIE,MARCHÉ',
  de: 'HOTEL,IMBISS,24H,KNEIPE,APOTHEKE,KINO,KARAOKE,REIFEN,GASTHAUS,SPIELHALLE,WASCHSALON,PARKHAUS,TAXI,FITNESS,BÜCHER,MARKT',
  it: 'HOTEL,PASTA,24H,BAR,FARMACIA,CINEMA,KARAOKE,GOMME,TRATTORIA,SALA GIOCHI,LAVANDERIA,PARCHEGGIO,TAXI,PALESTRA,LIBRI,MERCATO',
  pt: 'HOTEL,PASTÉIS,24H,BAR,FARMÁCIA,CINEMA,KARAOKÊ,PNEUS,PADARIA,JOGOS,LAVANDERIA,GARAGEM,TÁXI,ACADEMIA,LIVROS,MERCADO',
  ru: 'ОТЕЛЬ,ПЕЛЬМЕНИ,24 ЧАСА,БАР,АПТЕКА,КИНО,КАРАОКЕ,ШИНЫ,КАФЕ,ИГРЫ,ПРАЧЕЧНАЯ,ПАРКИНГ,ТАКСИ,СПОРТЗАЛ,КНИГИ,РЫНОК',
  th: 'โรงแรม,ก๋วยเตี๋ยว,24 ชม.,บาร์,ร้านยา,โรงหนัง,คาราโอเกะ,ยางรถ,อาหารตามสั่ง,เกม,ซักรีด,ที่จอดรถ,แท็กซี่,ฟิตเนส,หนังสือ,ตลาด',
  tr: 'OTEL,KEBAP,24 SAAT,ÇAY,ECZANE,SİNEMA,BAKLAVA,LASTİK,LOKANTA,OYUN,KURU TEM.,OTOPARK,TAKSİ,SPOR,KİTAP,ÇARŞI',
  vi: 'KHÁCH SẠN,PHỞ,24H,BIA HƠI,NHÀ THUỐC,RẠP PHIM,KARAOKE,LỐP XE,CƠM TẤM,GAME,GIẶT ỦI,ĐỖ XE,TAXI,GYM,SÁCH,CHỢ',
  id: 'HOTEL,BAKMI,24 JAM,KOPI,APOTEK,BIOSKOP,KARAOKE,BAN MOBIL,WARUNG,PULSA,LAUNDRY,PARKIR,TAKSI,GYM,BUKU,PASAR',
  el: 'ΞΕΝΟΔΟΧΕΙΟ,ΨΗΤΑ,24ΩΡΟ,ΚΑΦΕ,ΦΑΡΜΑΚΕΙΟ,ΣΙΝΕΜΑ,ΜΟΥΣΙΚΗ,ΕΛΑΣΤΙΚΑ,ΤΑΒΕΡΝΑ,ΠΑΙΧΝΙΔΙΑ,ΠΛΥΝΤΗΡΙΟ,PARKING,ΤΑΞΙ,GYM,ΒΙΒΛΙΑ,ΑΓΟΡΑ',
};
export const shopWords = (lang: Lang): readonly string[] => WORDS[lang].split(',');

/** Indian cities by the script of their state, each with its name in that script. */
const INDIA: [Lang, string][] = [
  ['mr', 'Mumbai मुंबई|Pune पुणे|Nagpur नागपूर|Nashik नाशिक|Kolhapur कोल्हापूर|Solapur सोलापूर|Goa गोंय'],
  ['hi', 'Delhi दिल्ली|Jaipur जयपुर|Lucknow लखनऊ|Kanpur कानपुर|Indore इंदौर|Bhopal भोपाल|Patna पटना|Agra आगरा|Varanasi वाराणसी|Dehradun देहरादून|Ranchi रांची|Raipur रायपुर|Jodhpur जोधपुर|Udaipur उदयपुर|Kota कोटा|Gwalior ग्वालियर|Jabalpur जबलपुर|Prayagraj प्रयागराज|Gorakhpur गोरखपुर|Meerut मेरठ|Bareilly बरेली|Jamshedpur जमशेदपुर|Dhanbad धनबाद|Shimla शिमला|Jammu जम्मू|Leh लेह|Udhampur उधमपुर|Katra कटड़ा|Manali मनाली|Kullu कुल्लू|Dharamshala धर्मशाला|Mandi मंडी|Keylong केलांग|Nainital नैनीताल|Mussoorie मसूरी|Rishikesh ऋषिकेश|Haridwar हरिद्वार|Joshimath जोशीमठ|Tawang तवांग'],
  // In Kashmir a sign says it three times: Urdu, Hindi, English.
  ['ur', 'Srinagar سری نگر/श्रीनगर|Gulmarg گلمرگ/गुलमर्ग|Sonamarg سونمرگ/सोनमर्ग|Pahalgam پہلگام/पहलगाम|Anantnag اننت ناگ/अनंतनाग|Baramulla بارہمولہ/बारामूला|Ganderbal گاندربل/गांदरबल|Kupwara کپواڑہ/कुपवाड़ा|Qazigund قاضی گنڈ/क़ाज़ीगुंड|Banihal بانہال/बनिहाल|Drass دراس/द्रास|Kargil کرگل/कारगिल'],
  ['ne', 'Gangtok गान्तोक|Darjeeling दार्जिलिङ'],
  ['pa', 'Chandigarh ਚੰਡੀਗੜ੍ਹ|Amritsar ਅੰਮ੍ਰਿਤਸਰ|Ludhiana ਲੁਧਿਆਣਾ|Jalandhar ਜਲੰਧਰ'],
  ['gu', 'Ahmedabad અમદાવાદ|Surat સુરત|Vadodara વડોદરા|Rajkot રાજકોટ'],
  ['bn', 'Kolkata কলকাতা|Siliguri শিলিগুড়ি|Agartala আগরতলা|Guwahati গুৱাহাটী'],
  ['od', 'Bhubaneswar ଭୁବନେଶ୍ୱର'],
  ['te', 'Hyderabad హైదరాబాద్|Visakhapatnam విశాఖపట్నం|Vijayawada విజయవాడ|Tirupati తిరుపతి|Warangal వరంగల్'],
  ['kn', 'Bengaluru ಬೆಂಗಳೂರು|Mysuru ಮೈಸೂರು|Mangaluru ಮಂಗಳೂರು|Hubballi ಹುಬ್ಬಳ್ಳಿ'],
  ['ta', 'Chennai சென்னை|Coimbatore கோயம்புத்தூர்|Madurai மதுரை|Tiruchirappalli திருச்சிராப்பள்ளி|Puducherry புதுச்சேரி'],
  ['ml', 'Kochi കൊച്ചി|Thiruvananthapuram തിരുവനന്തപുരം|Kozhikode കോഴിക്കോട്'],
  ['en', 'Shillong|Imphal'],
];
/** The same for cities elsewhere whose script is not the Latin one. */
const ABROAD =
  'Karachi کراچی|Lahore لاہور|Islamabad اسلام آباد|Dhaka ঢাকা|Chittagong চট্টগ্রাম|Colombo කොළඹ|Kathmandu काठमाडौं|Tehran تهران|Baghdad بغداد|Dubai دبي|Abu Dhabi أبوظبي|Doha الدوحة|Riyadh الرياض|Jeddah جدة|Kuwait City مدينة الكويت|Manama المنامة|Muscat مسقط|Amman عمّان|Beirut بيروت|Cairo القاهرة|Alexandria الإسكندرية|Casablanca الدار البيضاء|Marrakesh مراكش|Algiers الجزائر|Tunis تونس|Tripoli طرابلس|Khartoum الخرطوم|Jerusalem ירושלים|Tel Aviv תל אביב|Tbilisi თბილისი|Yerevan Երևան|' +
  'Tokyo 東京|Yokohama 横浜|Osaka 大阪|Nagoya 名古屋|Kyoto 京都|Sapporo 札幌|Fukuoka 福岡|Seoul 서울|Busan 부산|Incheon 인천|Pyongyang 평양|Beijing 北京|Shanghai 上海|Guangzhou 广州|Shenzhen 深圳|Chengdu 成都|Wuhan 武汉|Xi\'an 西安|Hangzhou 杭州|Chongqing 重庆|Harbin 哈尔滨|Hong Kong 香港|Macau 澳門|Taipei 臺北|Kaohsiung 高雄|' +
  'Bangkok กรุงเทพฯ|Chiang Mai เชียงใหม่|Phnom Penh ភ្នំពេញ|Vientiane ວຽງຈັນ|Yangon ရန်ကုန်|Athens Αθήνα|Thessaloniki Θεσσαλονίκη|Nicosia Λευκωσία|Sofia София|Belgrade Београд|Skopje Скопје|Kyiv Київ|Lviv Львів|Odesa Одеса|Minsk Мінск|Moscow Москва|Saint Petersburg Санкт-Петербург|Kazan Казань|Yekaterinburg Екатеринбург|Novosibirsk Новосибирск|Vladivostok Владивосток|Almaty Алматы|Bishkek Бишкек|Ulaanbaatar Улаанбаатар';

/** A known part of a city, for the signs over the road. */
export interface Area { name: string; local: string; lat: number; lon: number }
const AREAS =
  'Bandra वांद्रे 19.06 72.84|Andheri अंधेरी 19.12 72.85|Thane ठाणे 19.22 72.98|Navi Mumbai नवी मुंबई 19.03 73.03|Borivali बोरिवली 19.23 72.86|Colaba कुलाबा 18.91 72.82|' +
  'Dwarka द्वारका 28.59 77.05|Noida नोएडा 28.57 77.32|Gurugram गुरुग्राम 28.46 77.03|Rohini रोहिणी 28.73 77.12|Faridabad फरीदाबाद 28.41 77.31|Ghaziabad ग़ाज़ियाबाद 28.67 77.45|' +
  'Whitefield ವೈಟ್‌ಫೀಲ್ಡ್ 12.97 77.75|Electronic City ಎಲೆಕ್ಟ್ರಾನಿಕ್ ಸಿಟಿ 12.84 77.66|Yelahanka ಯಲಹಂಕ 13.1 77.6|Kengeri ಕೆಂಗೇರಿ 12.91 77.48|Hebbal ಹೆಬ್ಬಾಳ 13.04 77.59|' +
  'Secunderabad సికింద్రాబాద్ 17.44 78.5|Gachibowli గచ్చిబౌలి 17.44 78.35|Shamshabad శంషాబాద్ 17.26 78.39|Kukatpally కూకట్‌పల్లి 17.49 78.4|' +
  'T. Nagar தி. நகர் 13.04 80.23|Tambaram தாம்பரம் 12.92 80.12|Guindy கிண்டி 13.01 80.22|Ambattur அம்பத்தூர் 13.11 80.15|Sriperumbudur ஸ்ரீபெரும்புதூர் 12.97 79.94|' +
  'Howrah হাওড়া 22.59 88.31|Salt Lake সল্ট লেক 22.58 88.42|New Town নিউ টাউন 22.58 88.48|Dum Dum দমদম 22.63 88.42|Barasat বারাসাত 22.72 88.48|' +
  'Hinjawadi हिंजवडी 18.59 73.74|Hadapsar हडपसर 18.5 73.93|Pimpri पिंपरी 18.63 73.8|Kothrud कोथरूड 18.51 73.81|Lonavala लोणावळा 18.75 73.41|' +
  'Gandhinagar ગાંધીનગર 23.22 72.65|Maninagar મણિનગર 23 72.6|Bopal બોપલ 23.03 72.46|Sanand સાણંદ 22.99 72.38|' +
  'Amber आमेर 26.99 75.85|Sanganer सांगानेर 26.82 75.79|Mansarovar मानसरोवर 26.86 75.76|Gomti Nagar गोमती नगर 26.85 81|Alambagh आलमबाग 26.81 80.9|Barabanki बाराबंकी 26.93 81.19|' +
  'Varachha વરાછા 21.21 72.87|Adajan અડાજણ 21.2 72.79|Hazira હજીરા 21.12 72.64|Edappally ഇടപ്പള്ളി 10.02 76.31|Aluva ആലുവ 10.11 76.35|Fort Kochi ഫോർട്ട് കൊച്ചി 9.97 76.24|' +
  'Mohali ਮੋਹਾਲੀ 30.7 76.72|Panchkula पंचकूला 30.69 76.86|Kharar ਖਰੜ 30.75 76.65|Danapur दानापुर 25.63 85.04|Hajipur हाजीपुर 25.69 85.21|Rau राऊ 22.63 75.81|Dewas देवास 22.97 76.05|Mhow महू 22.55 75.76|Sehore सीहोर 23.2 77.08|Mandideep मंडीदीप 23.09 77.53|Kamptee कामठी 21.22 79.2|Hingna हिंगणा 21.08 78.97|' +
  'Heathrow - 51.47 -0.45|Croydon - 51.38 -0.1|Stratford - 51.54 0|Watford - 51.66 -0.4|Brooklyn - 40.65 -73.95|Newark - 40.74 -74.17|Yonkers - 40.93 -73.9|Santa Monica - 34.02 -118.49|Pasadena - 34.15 -118.14|Long Beach - 33.77 -118.19|Oakland - 37.8 -122.27|San Mateo - 37.56 -122.32|Evanston - 42.05 -87.69|Cicero - 41.85 -87.75|' +
  'Shibuya 渋谷 35.66 139.7|Haneda 羽田 35.55 139.78|Ikebukuro 池袋 35.73 139.71|Chiba 千葉 35.61 140.12|Pudong 浦东 31.22 121.54|Hongqiao 虹桥 31.2 121.33|Gangnam 강남 37.5 127.03|Gimpo 김포 37.56 126.8|Versailles - 48.8 2.13|Saint-Denis - 48.94 2.36|Orly - 48.74 2.4|Potsdam - 52.4 13.06|Spandau - 52.54 13.2|Köpenick - 52.45 13.58|' +
  'Jebel Ali جبل علي 25.01 55.06|Sharjah الشارقة 25.35 55.42|Deira ديرة 25.27 55.32|Changi - 1.36 103.99|Jurong - 1.33 103.74|Woodlands - 1.44 103.79|Parramatta - -33.81 151|Bondi - -33.89 151.27|Penrith - -33.75 150.69|Guarulhos - -23.46 -46.53|Osasco - -23.53 -46.79|Santo André - -23.66 -46.53|Khimki Химки 55.89 37.43|Kadıköy - 40.99 29.03|Bakırköy - 40.98 28.87';

/** "Latin name, then the same in another script". The split is where the plain letters end. */
const pair = (row: string): [string, string] => {
  const m = /^([A-Za-zÀ-ɏ'. -]+?)(?: ([^A-Za-zÀ-ɏ'. -].*))?$/.exec(row);
  return m ? [m[1]!, m[2] ?? ''] : [row, ''];
};
const names = new Map<string, { local: string; third?: string; lang?: Lang }>();
for (const [lang, rows] of INDIA) for (const row of rows.split('|')) {
  const [name, local] = pair(row);
  const [first, third] = local.split('/');
  names.set(`IN ${name}`, { local: first!, third, lang });
}
for (const row of ABROAD.split('|')) {
  const [name, local] = pair(row);
  names.set(name, { local });
}
const known = (name: string, country: string): { local: string; third?: string; lang?: Lang } | undefined => names.get(country === 'IN' ? `IN ${name}` : name);

/** The name as people there write it. Empty where that is the Latin one, or not known. */
export const localName = (name: string, country: string): string => known(name, country)?.local ?? '';
/** The name once more in Hindi, where the signs carry three scripts. */
export const thirdName = (name: string, country: string): string => known(name, country)?.third ?? '';
/** near is the closest listed city, for a village that is not listed itself. */
export const langFor = (country: string, city: string, near = ''): Lang => {
  if (country === 'IN') return known(city, country)?.lang ?? known(near, country)?.lang ?? 'hi';
  for (const l in SPOKEN) if (SPOKEN[l as Lang]!.includes(country)) return l as Lang;
  return 'en';
};
export const areas: readonly Area[] = AREAS.split('|').map((row) => {
  const m = /^(.*) (-?[\d.]+) (-?[\d.]+)$/.exec(row)!;
  const [name, local] = m[1]!.endsWith(' -') ? [m[1]!.slice(0, -2), ''] : pair(m[1]!);
  return { name: name!, local: local!, lat: Number(m[2]), lon: Number(m[3]) };
});

interface Row { name: string; local: string; third?: string; far: number }
/** Everything the signs over the road and the shops beside it say. */
export interface SignText {
  city: string;
  /** The same name in the script of the place, or empty. */
  local: string;
  /** And in a third script, in Kashmir. */
  third: string;
  temp: string;
  /** Parts of this city, and other cities, each with its true distance. */
  near: Row[];
  away: Row[];
  colour: string;
  lang: Lang;
  land: Land;
}

/** Motorway signs are blue in these countries and green in most others. */
const BLUE = 'DE GB FR NL BE ES PT AT IE LU PL CZ SK HU RO BG NO RU BY UA ZA TR';
export const signColour = (country: string): string => (BLUE.includes(country) ? '#0b4a94' : '#0a5a3c');
/** Where a distance on a sign is in miles. */
export const inMiles = (country: string): boolean => country === 'US' || country === 'GB';
