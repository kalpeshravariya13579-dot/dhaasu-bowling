/* Safar — static data: currencies, countries, emergency numbers, phrases, templates */
window.SD = (function () {
  const CUR = {
    INR: ['Indian Rupee', '🇮🇳'], VND: ['Vietnamese Dong', '🇻🇳'], USD: ['US Dollar', '🇺🇸'], EUR: ['Euro', '🇪🇺'],
    GBP: ['British Pound', '🇬🇧'], AED: ['UAE Dirham', '🇦🇪'], THB: ['Thai Baht', '🇹🇭'], SGD: ['Singapore Dollar', '🇸🇬'],
    MYR: ['Malaysian Ringgit', '🇲🇾'], IDR: ['Indonesian Rupiah', '🇮🇩'], JPY: ['Japanese Yen', '🇯🇵'], KRW: ['Korean Won', '🇰🇷'],
    CNY: ['Chinese Yuan', '🇨🇳'], HKD: ['Hong Kong Dollar', '🇭🇰'], AUD: ['Australian Dollar', '🇦🇺'], CAD: ['Canadian Dollar', '🇨🇦'],
    NZD: ['NZ Dollar', '🇳🇿'], CHF: ['Swiss Franc', '🇨🇭'], NPR: ['Nepali Rupee', '🇳🇵'], LKR: ['Sri Lankan Rupee', '🇱🇰'],
    MVR: ['Maldivian Rufiyaa', '🇲🇻'], BDT: ['Bangladeshi Taka', '🇧🇩'], BTN: ['Bhutanese Ngultrum', '🇧🇹'], TRY: ['Turkish Lira', '🇹🇷'],
    SAR: ['Saudi Riyal', '🇸🇦'], QAR: ['Qatari Riyal', '🇶🇦'], OMR: ['Omani Rial', '🇴🇲'], KHR: ['Cambodian Riel', '🇰🇭'],
    LAK: ['Lao Kip', '🇱🇦'], PHP: ['Philippine Peso', '🇵🇭'], ZAR: ['South African Rand', '🇿🇦'], EGP: ['Egyptian Pound', '🇪🇬'],
    RUB: ['Russian Ruble', '🇷🇺'], GEL: ['Georgian Lari', '🇬🇪'], AZN: ['Azerbaijani Manat', '🇦🇿'], KZT: ['Kazakh Tenge', '🇰🇿'],
    MUR: ['Mauritian Rupee', '🇲🇺'], KES: ['Kenyan Shilling', '🇰🇪']
  };
  // approximate per-1-INR seed rates, used only until live rates load (marked "approx")
  const SEED = { INR: 1, VND: 300, USD: 0.0114, EUR: 0.0098, GBP: 0.0085, AED: 0.042, THB: 0.37, SGD: 0.0147, MYR: 0.049, IDR: 188,
    JPY: 1.72, KRW: 16, CNY: 0.082, HKD: 0.089, AUD: 0.0174, CAD: 0.0157, NZD: 0.019, CHF: 0.0091, NPR: 1.6, LKR: 3.4,
    MVR: 0.176, BDT: 1.39, BTN: 1, TRY: 0.47, SAR: 0.043, QAR: 0.0415, OMR: 0.0044, KHR: 46, LAK: 247, PHP: 0.65,
    ZAR: 0.2, EGP: 0.56, RUB: 0.9, GEL: 0.031, AZN: 0.0194, KZT: 5.9, MUR: 0.52, KES: 1.47 };

  const COUNTRY = {
    VN: ['Vietnam', 'VND', 'Asia/Ho_Chi_Minh'], TH: ['Thailand', 'THB', 'Asia/Bangkok'], AE: ['UAE', 'AED', 'Asia/Dubai'],
    SG: ['Singapore', 'SGD', 'Asia/Singapore'], MY: ['Malaysia', 'MYR', 'Asia/Kuala_Lumpur'], ID: ['Indonesia', 'IDR', 'Asia/Makassar'],
    JP: ['Japan', 'JPY', 'Asia/Tokyo'], KR: ['South Korea', 'KRW', 'Asia/Seoul'], CN: ['China', 'CNY', 'Asia/Shanghai'],
    HK: ['Hong Kong', 'HKD', 'Asia/Hong_Kong'], AU: ['Australia', 'AUD', 'Australia/Sydney'], CA: ['Canada', 'CAD', 'America/Toronto'],
    NZ: ['New Zealand', 'NZD', 'Pacific/Auckland'], CH: ['Switzerland', 'CHF', 'Europe/Zurich'], NP: ['Nepal', 'NPR', 'Asia/Kathmandu'],
    LK: ['Sri Lanka', 'LKR', 'Asia/Colombo'], MV: ['Maldives', 'MVR', 'Indian/Maldives'], BD: ['Bangladesh', 'BDT', 'Asia/Dhaka'],
    BT: ['Bhutan', 'BTN', 'Asia/Thimphu'], TR: ['Turkey', 'TRY', 'Europe/Istanbul'], SA: ['Saudi Arabia', 'SAR', 'Asia/Riyadh'],
    QA: ['Qatar', 'QAR', 'Asia/Qatar'], OM: ['Oman', 'OMR', 'Asia/Muscat'], KH: ['Cambodia', 'USD', 'Asia/Phnom_Penh'],
    LA: ['Laos', 'LAK', 'Asia/Vientiane'], PH: ['Philippines', 'PHP', 'Asia/Manila'], ZA: ['South Africa', 'ZAR', 'Africa/Johannesburg'],
    EG: ['Egypt', 'EGP', 'Africa/Cairo'], RU: ['Russia', 'RUB', 'Europe/Moscow'], GE: ['Georgia', 'GEL', 'Asia/Tbilisi'],
    AZ: ['Azerbaijan', 'AZN', 'Asia/Baku'], KZ: ['Kazakhstan', 'KZT', 'Asia/Almaty'], MU: ['Mauritius', 'MUR', 'Indian/Mauritius'],
    KE: ['Kenya', 'KES', 'Africa/Nairobi'], US: ['USA', 'USD', 'America/New_York'], GB: ['UK', 'GBP', 'Europe/London'],
    FR: ['France', 'EUR', 'Europe/Paris'], DE: ['Germany', 'EUR', 'Europe/Berlin'], IT: ['Italy', 'EUR', 'Europe/Rome'],
    ES: ['Spain', 'EUR', 'Europe/Madrid'], NL: ['Netherlands', 'EUR', 'Europe/Amsterdam'], AT: ['Austria', 'EUR', 'Europe/Vienna'],
    GR: ['Greece', 'EUR', 'Europe/Athens'], PT: ['Portugal', 'EUR', 'Europe/Lisbon'], BE: ['Belgium', 'EUR', 'Europe/Brussels'],
    IN: ['India', 'INR', 'Asia/Kolkata']
  };

  const EMERGENCY = {
    VN: [['🚓', 'Police', '113'], ['🚒', 'Fire', '114'], ['🚑', 'Ambulance', '115']],
    TH: [['🚓', 'Police', '191'], ['🧭', 'Tourist Police', '1155'], ['🚑', 'Ambulance', '1669'], ['🚒', 'Fire', '199']],
    AE: [['🚓', 'Police', '999'], ['🚑', 'Ambulance', '998'], ['🚒', 'Fire', '997']],
    SG: [['🚓', 'Police', '999'], ['🚑', 'Ambulance / Fire', '995']],
    MY: [['🆘', 'Emergency', '999']], JP: [['🚓', 'Police', '110'], ['🚑', 'Ambulance / Fire', '119']],
    US: [['🆘', 'Emergency', '911']], CA: [['🆘', 'Emergency', '911']], GB: [['🆘', 'Emergency', '999']],
    NP: [['🚓', 'Police', '100'], ['🧭', 'Tourist Police', '1144'], ['🚑', 'Ambulance', '102']],
    IN: [['🆘', 'Emergency', '112']]
  };
  const EMBASSY = {
    VN: [
      { name: 'Embassy of India, Hanoi', addr: '58-60 Tran Hung Dao St, Cua Nam Ward, Hanoi', q: 'Embassy of India Hanoi',
        phones: [['Emergency 24×7 (WhatsApp too)', '+84913089165'], ['Reception', '+842438244989']] },
      { name: 'Consulate General of India, Ho Chi Minh City', addr: 'Ho Chi Minh City', q: 'Consulate General of India Ho Chi Minh City',
        phones: [['Emergency', '+84917180776']] }
    ]
  };

  const PHRASES = {
    VN: { lang: 'vi-VN', name: 'Vietnamese', list: [
      ['Hello', 'Xin chào', 'sin chow'], ['Thank you', 'Cảm ơn', 'kahm un'], ['How much?', 'Bao nhiêu tiền?', 'bow nyew tee-en'],
      ['Too expensive!', 'Đắt quá!', 'dut kwa'], ['Can you give a discount?', 'Giảm giá được không?', 'zahm zah duck khom'],
      ['I am vegetarian', 'Tôi ăn chay', 'toy an chay'], ['No meat, no fish', 'Không thịt, không cá', 'khom tit, khom ka'],
      ['No egg', 'Không trứng', 'khom troong'], ['Not spicy', 'Không cay', 'khom kai'], ['Bill, please', 'Tính tiền', 'ting tee-en'],
      ['Where is the toilet?', 'Nhà vệ sinh ở đâu?', 'nya vay sin uh dow'], ['I don\'t understand', 'Tôi không hiểu', 'toy khom hew'],
      ['Stop here', 'Dừng ở đây', 'zung uh day'], ['Go straight', 'Đi thẳng', 'dee tang'], ['Turn left', 'Rẽ trái', 'zeh chai'],
      ['Turn right', 'Rẽ phải', 'zeh fai'], ['Help me!', 'Cứu tôi với!', 'koo toy voy'], ['Water', 'Nước', 'nuoc'], ['Yes / No', 'Vâng / Không', 'vung / khom']
    ] },
    TH: { lang: 'th-TH', name: 'Thai', list: [
      ['Hello', 'สวัสดี', 'sa-wat-dee (krub/ka)'], ['Thank you', 'ขอบคุณ', 'khop khun'], ['How much?', 'เท่าไหร่', 'tao rai'],
      ['Too expensive', 'แพงไป', 'paeng pai'], ['Not spicy', 'ไม่เผ็ด', 'mai phet'], ['I eat vegetarian', 'กินเจ', 'gin jay'],
      ['Where is the toilet?', 'ห้องน้ำอยู่ที่ไหน', 'hong naam yoo tee nai'], ['Help!', 'ช่วยด้วย', 'chuay duay']
    ] }
  };

  const PLACE_CATS = { sight: ['🏛️', 'Sightseeing'], food: ['🍜', 'Food'], stay: ['🏨', 'Stay'], shop: ['🛍️', 'Shopping'],
    nature: ['🌿', 'Nature'], activity: ['🎯', 'Activity'], night: ['🌙', 'Nightlife'], transport: ['✈️', 'Transport'] };
  const EXP_CATS = { food: ['🍜', 'Food', '#f59e0b'], transport: ['🚕', 'Transport', '#06b6d4'], stay: ['🏨', 'Stay', '#8b5cf6'],
    flight: ['✈️', 'Flights', '#0ea5e9'], tickets: ['🎟️', 'Tickets', '#f43f5e'], shopping: ['🛍️', 'Shopping', '#ec4899'], sim: ['📶', 'SIM / Net', '#3b82f6'],
    visa: ['🛂', 'Visa / Insurance', '#a855f7'], health: ['💊', 'Health', '#22c55e'], other: ['🎁', 'Other', '#94a3b8'] };
  // booking types: [emoji, label, expense category, default title, title placeholder, ref placeholder, date label, 2nd date label]
  const BOOK_TYPES = {
    flight: ['✈️', 'Flight', 'flight', 'Flight tickets', 'e.g. Mumbai → Hanoi', 'PNR / booking ref', 'Flight date', ''],
    hotel: ['🏨', 'Hotel', 'stay', 'Hotel stay', 'e.g. Seashore Hotel, Da Nang', 'Booking no. / confirmation', 'Check-in', 'Check-out'],
    visa: ['🛂', 'Visa', 'visa', 'Visa fees', 'e.g. Vietnam e-Visa', 'Application / visa no.', 'Valid from', 'Valid till'],
    ins: ['🛡️', 'Insurance', 'visa', 'Travel insurance', 'e.g. Travel insurance', 'Policy no.', 'Starts', 'Ends'],
    train: ['🚆', 'Train / Bus', 'transport', 'Train / bus tickets', 'e.g. Hanoi → Sapa bus', 'Ticket / PNR no.', 'Date', ''],
    tour: ['🎟️', 'Tour / Activity', 'tickets', 'Tour booking', 'e.g. Ha Long Bay cruise', 'Booking ref', 'Date', ''],
    wifi: ['📶', 'Wi-Fi', 'other', 'Wi-Fi', 'Network name e.g. Seashore_Guest', 'Password', 'From', ''],
    sim: ['📱', 'SIM / eSIM', 'sim', 'SIM / eSIM', 'e.g. Viettel eSIM 10 days', 'Number / plan / activation code', 'Activated', 'Valid till'],
    id: ['🪪', 'Passport / ID', 'other', 'Passport', 'e.g. Kalpesh passport', 'Number', 'Issued', 'Expires'],
    other: ['📄', 'Other', 'other', 'Booking', 'e.g. Forex card, airport cab', 'Number / note', 'Date', ''] };
  const PLACE_EXP = { sight: 'tickets', food: 'food', stay: 'stay', shop: 'shopping', nature: 'tickets', activity: 'tickets', night: 'food', transport: 'transport' };

  const PACKING = [
    ['📄 Documents', ['Passport (6+ months validity)', 'Visa / e-Visa printout', 'Flight tickets', 'Hotel bookings', 'Travel insurance', 'Forex card / USD cash', 'Aadhaar / PAN copy', 'Passport photos (2)']],
    ['🔌 Electronics', ['Phone + charger', 'Power bank (cabin bag only)', 'Universal adapter', 'Earphones', 'International SIM / eSIM plan']],
    ['👕 Clothes', ['Light jacket / sweater', 'T-shirts', 'Jeans / trousers', 'Comfortable walking shoes', 'Slippers', 'Night wear', 'Cap & sunglasses']],
    ['🧴 Toiletries', ['Toothbrush & paste', 'Sunscreen', 'Moisturiser / lip balm', 'Deodorant', 'Wet wipes & tissues', 'Hand sanitiser']],
    ['💊 Health', ['Personal medicines', 'Paracetamol', 'ORS sachets', 'Band-aids', 'Motion-sickness tablets', 'Masks']],
    ['🍪 Food (veg backup)', ['Khakhra / thepla / dry snacks', 'Instant poha / upma cups', 'Masala & chutney packets']],
    ['🎒 Misc', ['Umbrella / raincoat', 'Small day backpack', 'Water bottle', 'Pen (immigration form)', 'Bag lock']]
  ];

  // Hanoi starter plan: d = day index (0-based), -1 = wishlist
  const SAMPLE_HANOI = [
    [0, '10:00', 'transport', 'Noi Bai Airport (arrival)', 21.2187, 105.8042, 'Buy local SIM + some VND cash at airport. Grab/taxi to Old Quarter ~45 min.'],
    [0, '13:00', 'stay', 'Hotel check-in — Old Quarter', 21.0340, 105.8500, 'Edit this with your hotel name & address.'],
    [0, '15:30', 'sight', 'Hoan Kiem Lake & Ngoc Son Temple', 21.0288, 105.8525, 'Red The Huc bridge, evening lake walk.'],
    [0, '17:30', 'activity', 'Thang Long Water Puppet Theatre', 21.0318, 105.8536, 'Book tickets in advance.'],
    [0, '19:30', 'night', 'Ta Hien Beer Street', 21.0354, 105.8521, 'Old Quarter night vibe & street food.'],
    [1, '08:00', 'sight', 'Ho Chi Minh Mausoleum', 21.0368, 105.8346, 'Morning only — check open days. Dress modestly.'],
    [1, '09:30', 'sight', 'One Pillar Pagoda', 21.0359, 105.8335, ''],
    [1, '10:30', 'sight', 'Temple of Literature', 21.0293, 105.8355, 'Vietnam\'s first university (1076).'],
    [1, '14:30', 'sight', 'Hoa Lo Prison Museum', 21.0252, 105.8466, ''],
    [1, '16:00', 'sight', 'St. Joseph\'s Cathedral', 21.0287, 105.8490, 'Egg coffee cafés nearby.'],
    [1, '17:30', 'activity', 'Hanoi Train Street', 21.0293, 105.8442, 'Train timings change — ask locally. Approx location.'],
    [2, '08:00', 'nature', 'Tran Quoc Pagoda & West Lake', 21.0480, 105.8368, 'Oldest pagoda in Hanoi, lake sunrise.'],
    [2, '10:00', 'sight', 'Long Bien Bridge', 21.0425, 105.8575, 'Historic steel bridge, photo spot.'],
    [2, '11:00', 'shop', 'Dong Xuan Market', 21.0381, 105.8493, 'Souvenirs, clothes, dry fruits. Bargain!'],
    [-1, '', 'nature', 'Ha Long Bay cruise', 20.9101, 107.1839, 'Full-day / overnight. ~2.5–3 h each way by road.'],
    [-1, '', 'nature', 'Ninh Binh — Trang An boat ride', 20.2560, 105.8920, 'Day trip, ~2 h by road. Approx location.'],
    [-1, '', 'nature', 'Sapa', 22.3364, 103.8438, 'Overnight trip — mountains & rice terraces.']
  ];

  const WX = { 0: ['☀️', 'Clear'], 1: ['🌤️', 'Mostly clear'], 2: ['⛅', 'Partly cloudy'], 3: ['☁️', 'Cloudy'], 45: ['🌫️', 'Fog'], 48: ['🌫️', 'Fog'],
    51: ['🌦️', 'Drizzle'], 53: ['🌦️', 'Drizzle'], 55: ['🌧️', 'Drizzle'], 61: ['🌧️', 'Light rain'], 63: ['🌧️', 'Rain'], 65: ['🌧️', 'Heavy rain'],
    71: ['🌨️', 'Snow'], 73: ['🌨️', 'Snow'], 75: ['❄️', 'Heavy snow'], 80: ['🌦️', 'Showers'], 81: ['🌧️', 'Showers'], 82: ['⛈️', 'Heavy showers'],
    95: ['⛈️', 'Thunderstorm'], 96: ['⛈️', 'Thunderstorm'], 99: ['⛈️', 'Thunderstorm'] };

  const COLORS = ['#8b5cf6', '#06b6d4', '#f43f5e', '#22c55e', '#f59e0b', '#3b82f6', '#ec4899', '#14b8a6', '#a855f7', '#ef4444', '#84cc16', '#0ea5e9'];
  const DAY_COLORS = ['#8b5cf6', '#06b6d4', '#f43f5e', '#22c55e', '#f59e0b', '#3b82f6', '#ec4899', '#14b8a6'];
  // 3 free public brokers — every record is stored (retained) on all of them; any one working is enough
  const BROKERS = ['wss://broker.hivemq.com:8884/mqtt', 'wss://broker.emqx.io:8084/mqtt', 'wss://test.mosquitto.org:8081'];
  // live location sharing with the group — switched off for now (set true to bring it back)
  const LIVE_SHARE = true; // off by default per person; 'saver' mode sends every few minutes to save battery
  const APP_URL = 'https://kalpeshravariya13579-dot.github.io/dhaasu-bowling/safar/'; // set when hosted (GitHub Pages) — used in invite messages

  // food guide (Vietnam) — prices are rough 2026 street → restaurant ranges in VND
  const FOOD = { VN: {
    say: [['I am vegetarian', 'Tôi ăn chay', 'toy an chai'], ['No meat, no fish', 'Không thịt, không cá', 'khom tit, khom ka'], ['No beef', 'Không thịt bò', 'khom tit baw'],
      ['No pork', 'Không thịt lợn (South: heo)', 'khom tit lun / heo'], ['No fish sauce', 'Không nước mắm', 'khom nuk mum'], ['No egg', 'Không trứng', 'khom chung'],
      ['Not spicy', 'Không cay', 'khom kai'], ['Do you have vegetarian dishes?', 'Có món chay không?', 'kaw mon chai khom'], ['I am allergic to peanuts', 'Tôi bị dị ứng đậu phộng', 'toy bee yee ung dow fong'],
      ['Little sugar', 'Ít đường', 'eet duong'], ['No ice', 'Không đá', 'khom da'], ['Very tasty!', 'Ngon quá!', 'ngon kwa'], ['The bill, please', 'Tính tiền', 'ting tee-en']],
    dishes: [['🍜', 'Phở bò', 'Beef noodle soup — Hanoi classic', 'beef', '50k–80k'], ['🍜', 'Phở chay', 'Vegetarian pho', 'veg', '40k–70k'],
      ['🥖', 'Bánh mì', 'Baguette sandwich (ask: chay / trứng = veg / egg)', 'any', '20k–45k'], ['🍢', 'Bún chả', 'Grilled pork + noodles — Hanoi special', 'pork', '40k–70k'],
      ['🥞', 'Bánh xèo', 'Crispy pancake (chay = veg)', 'any', '30k–70k'], ['🥗', 'Gỏi cuốn chay', 'Fresh veg spring rolls', 'veg', '30k–60k'],
      ['🍚', 'Cơm chay', 'Vegetarian rice plate — look for "Quán chay"', 'veg', '40k–80k'], ['🍛', 'Cơm chiên / cơm rang', 'Fried rice (rau = veg)', 'any', '45k–90k'],
      ['🥬', 'Rau muống xào tỏi', 'Morning glory with garlic — ask: không nước mắm', 'veg', '30k–60k'], ['🍅', 'Đậu phụ sốt cà chua', 'Tofu in tomato sauce', 'veg', '35k–60k'],
      ['🍜', 'Mì Quảng', 'Da Nang turmeric noodles', 'any', '30k–50k'], ['🍮', 'Chè', 'Sweet dessert soup', 'veg', '15k–35k'],
      ['☕', 'Cà phê sữa đá', 'Iced coffee with condensed milk', 'veg', '20k–45k'], ['🥚', 'Cà phê trứng', 'Egg coffee — Hanoi special (has egg)', 'egg', '35k–60k'],
      ['🥤', 'Nước mía', 'Sugarcane juice', 'veg', '10k–20k'], ['🍹', 'Sinh tố', 'Fruit smoothie', 'veg', '30k–50k']],
    tips: ['"Chay" = vegetarian. Look for signs "Quán chay" / "Nhà hàng chay" (Buddhist veg restaurants).', 'Many dishes use fish sauce (nước mắm) or meat broth even when they look veg — say the phrases above.',
      'Street stalls are cash-only — keep small notes (10k, 20k, 50k).', 'Old Quarter / tourist streets cost more than side streets.', 'For Indian food, search "Indian restaurant" in Add place or Google Maps.'] } };
  return { FOOD, CUR, SEED, COUNTRY, EMERGENCY, EMBASSY, PHRASES, PLACE_CATS, EXP_CATS, BOOK_TYPES, PLACE_EXP, PACKING, SAMPLE_HANOI, WX, COLORS, DAY_COLORS, BROKERS, APP_URL, LIVE_SHARE };
})();
