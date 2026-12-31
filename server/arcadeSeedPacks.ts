export interface TriviaQuestionSeed {
  id: string;
  category: string;
  question: string;
  options: [string, string, string, string];
  correctIndex: 0 | 1 | 2 | 3;
}

export interface GuessItemSeed {
  id: string;
  category: string;
  hint: string;
  answer: string;
  acceptedAnswers: string[];
  svg: string;
}

function wrapSvg(bgTop: string, bgBottom: string, body: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 240" width="360" height="240">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${bgTop}"/>
      <stop offset="100%" stop-color="${bgBottom}"/>
    </linearGradient>
  </defs>
  <rect width="360" height="240" rx="18" fill="url(#bg)"/>
  ${body}
</svg>`;
}

export const SEED_TRIVIA_QUESTIONS: TriviaQuestionSeed[] = [
  {
    id: 'trv-s1',
    category: 'Hospitality',
    question: 'Istilah "Turn Down Service" di hotel merujuk pada layanan apa?',
    options: [
      'Menolak tamu yang datang tanpa reservasi',
      'Merapikan kamar di sore/malam hari sebelum tamu tidur',
      'Mematikan AC kamar setelah check-out',
      'Mengantar barang tamu ke bandara',
    ],
    correctIndex: 1,
  },
  {
    id: 'trv-s2',
    category: 'Lombok & NTB',
    question: 'Gunung tertinggi kedua di Indonesia yang berada di Pulau Lombok adalah...',
    options: ['Gunung Agung', 'Gunung Tambora', 'Gunung Rinjani', 'Gunung Semeru'],
    correctIndex: 2,
  },
  {
    id: 'trv-s3',
    category: 'Kuliner',
    question: 'Makanan khas Lombok berbahan kangkung dengan sambal tomat pedas dan terasi disebut...',
    options: ['Ayam Taliwang', 'Plecing Kangkung', 'Sate Rembiga', 'Beberuk Terong'],
    correctIndex: 1,
  },
  {
    id: 'trv-s4',
    category: 'Hospitality',
    question: 'Apa kepanjangan dari istilah "DND" yang sering dipasang tamu di pintu kamar?',
    options: [
      'Do Not Delay',
      'Do Not Disturb',
      'Daily Night Duty',
      'Deluxe New Door',
    ],
    correctIndex: 1,
  },
  {
    id: 'trv-s5',
    category: 'Umum',
    question: 'Zona waktu resmi yang digunakan di Mataram, Nusa Tenggara Barat adalah...',
    options: ['WIB (UTC+7)', 'WITA (UTC+8)', 'WIT (UTC+9)', 'GMT (UTC+0)'],
    correctIndex: 1,
  },
  {
    id: 'trv-s6',
    category: 'Hospitality',
    question: 'Istilah "Late Check-Out" berarti tamu...',
    options: [
      'Datang check-in lebih malam dari jadwal',
      'Membatalkan reservasi di hari kedatangan',
      'Keluar kamar melewati jam check-out standar',
      'Mengganti tipe kamar saat menginap',
    ],
    correctIndex: 2,
  },
  {
    id: 'trv-s7',
    category: 'F&B',
    question: 'Dalam istilah restoran, singkatan "VIP" pada tabel reservasi umumnya merujuk pada...',
    options: [
      'Very Important Person',
      'Vegetarian Italian Plate',
      'Verified Invoice Payment',
      'Value Included Package',
    ],
    correctIndex: 0,
  },
  {
    id: 'trv-s8',
    category: 'Umum',
    question: 'Ibukota Provinsi Nusa Tenggara Barat adalah...',
    options: ['Praya', 'Sumbawa Besar', 'Mataram', 'Bima'],
    correctIndex: 2,
  },
  {
    id: 'trv-s9',
    category: 'Housekeeping',
    question: 'Istilah "Amenities" di kamar hotel mencakup benda berikut, kecuali...',
    options: ['Sabun & sampo', 'Sikat gigi', 'Kunci mobil pribadi tamu', 'Sandal hotel'],
    correctIndex: 2,
  },
  {
    id: 'trv-s10',
    category: 'Front Office',
    question: 'Tamu yang datang langsung ke hotel tanpa reservasi sebelumnya disebut...',
    options: ['No-Show', 'Walk-In', 'Back-to-Back', 'Day-Use'],
    correctIndex: 1,
  },
  {
    id: 'trv-s11',
    category: 'Umum',
    question: 'Planet yang dijuluki "Planet Merah" di tata surya adalah...',
    options: ['Venus', 'Mars', 'Jupiter', 'Merkurius'],
    correctIndex: 1,
  },
  {
    id: 'trv-s12',
    category: 'Lombok & NTB',
    question: 'Tiga pulau gili terkenal di Lombok Utara adalah Gili Trawangan, Gili Meno, dan...',
    options: ['Gili Nanggu', 'Gili Air', 'Gili Kedis', 'Gili Sudak'],
    correctIndex: 1,
  },
  {
    id: 'trv-s13',
    category: 'F&B',
    question: 'Minuman kopi klasik yang dibuat dari satu shot espresso dan susu kukus berbusa tipis disebut...',
    options: ['Americano', 'Cappuccino', 'Macchiato', 'Ristretto'],
    correctIndex: 1,
  },
  {
    id: 'trv-s14',
    category: 'Hospitality',
    question: 'Istilah "House Use" pada laporan kamar berarti kamar digunakan untuk...',
    options: [
      'Tamu grup wisata',
      'Kebutuhan internal manajemen/operasional hotel',
      'Tamu menginap gratis dari undian',
      'Kamar sedang diperbaiki total',
    ],
    correctIndex: 1,
  },
  {
    id: 'trv-s15',
    category: 'Umum',
    question: 'Berapa jumlah menit dalam 2 setengah jam?',
    options: ['120 menit', '135 menit', '150 menit', '165 menit'],
    correctIndex: 2,
  },
  {
    id: 'trv-s16',
    category: 'Safety',
    question: 'APAR adalah alat keselamatan kebakaran. Apa kepanjangan dari APAR?',
    options: [
      'Alat Pemadam Api Ringan',
      'Alat Pengaman Area Ruang',
      'Alarm Peringatan Asap Resmi',
      'Alat Pendingin Areal Ruangan',
    ],
    correctIndex: 0,
  },
  {
    id: 'trv-s17',
    category: 'Kuliner',
    question: 'Bumbu dapur berwarna kuning terang yang memberi warna khas pada nasi kuning adalah...',
    options: ['Lengkuas', 'Kencur', 'Kunyit', 'Jahe'],
    correctIndex: 2,
  },
  {
    id: 'trv-s18',
    category: 'Umum',
    question: 'Benua terluas di permukaan bumi adalah...',
    options: ['Afrika', 'Amerika', 'Asia', 'Eropa'],
    correctIndex: 2,
  },
  {
    id: 'trv-s19',
    category: 'Hospitality',
    question: 'Dalam istilah FO, kode kamar "VC" umumnya berarti...',
    options: ['Vacant Clean', 'Very Crowded', 'VIP Confirmed', 'Value Checked'],
    correctIndex: 0,
  },
  {
    id: 'trv-s20',
    category: 'Umum',
    question: 'Alat musik tradisional petik dari Indonesia timur (Rote, NTT) disebut...',
    options: ['Angklung', 'Sasando', 'Gamelan', 'Kolintang'],
    correctIndex: 1,
  },
];

export const SEED_GUESS_ITEMS: GuessItemSeed[] = [
  {
    id: 'gs-kopi',
    category: 'Minuman',
    hint: 'Minuman hangat favorit shift pagi & malam',
    answer: 'Kopi',
    acceptedAnswers: ['kopi', 'secangkir kopi', 'cangkir kopi', 'coffee', 'espresso'],
    svg: wrapSvg('#1F2937', '#0F172A', `
      <ellipse cx="170" cy="190" rx="95" ry="16" fill="#CBD5E1"/>
      <ellipse cx="170" cy="186" rx="76" ry="11" fill="#94A3B8"/>
      <path d="M112 108 H228 L216 176 C214 185 204 190 170 190 C136 190 126 185 124 176 Z" fill="#F8FAFC"/>
      <path d="M225 120 C260 120 262 162 220 164" fill="none" stroke="#F8FAFC" stroke-width="14" stroke-linecap="round"/>
      <ellipse cx="170" cy="108" rx="58" ry="12" fill="#451A03"/>
      <ellipse cx="170" cy="108" rx="50" ry="8" fill="#78350F"/>
      <path d="M148 84 Q140 66 154 50 Q162 40 152 28" fill="none" stroke="#E2E8F0" stroke-width="6" stroke-linecap="round" opacity="0.75"/>
      <path d="M174 82 Q184 62 170 46 Q162 34 176 22" fill="none" stroke="#E2E8F0" stroke-width="6" stroke-linecap="round" opacity="0.75"/>
      <path d="M198 86 Q192 68 202 56" fill="none" stroke="#E2E8F0" stroke-width="5" stroke-linecap="round" opacity="0.6"/>
    `),
  },
  {
    id: 'gs-kunci',
    category: 'Benda Hotel',
    hint: 'Dipakai untuk membuka pintu ruangan',
    answer: 'Kunci',
    acceptedAnswers: ['kunci', 'kunci pintu', 'kunci kamar', 'key'],
    svg: wrapSvg('#1E3A5F', '#0B1D39', `
      <g transform="rotate(-24 180 125)">
        <circle cx="115" cy="125" r="46" fill="#EAB308" stroke="#FDE047" stroke-width="6"/>
        <circle cx="105" cy="125" r="18" fill="#0B1D39"/>
        <rect x="155" y="114" width="125" height="22" rx="8" fill="#EAB308"/>
        <rect x="222" y="136" width="18" height="28" rx="4" fill="#CA8A04"/>
        <rect x="248" y="136" width="18" height="20" rx="4" fill="#CA8A04"/>
        <rect x="160" y="118" width="110" height="5" rx="2" fill="#FEF08A" opacity="0.7"/>
      </g>
      <circle cx="96" cy="70" r="4" fill="#FEF08A"/>
      <circle cx="270" cy="64" r="5" fill="#FEF08A" opacity="0.8"/>
    `),
  },
  {
    id: 'gs-payung',
    category: 'Benda Harian',
    hint: 'Melindungi tamu dari hujan dan panas matahari',
    answer: 'Payung',
    acceptedAnswers: ['payung', 'umbrella'],
    svg: wrapSvg('#0C4A6E', '#082F49', `
      <path d="M70 138 Q180 18 290 138 Z" fill="#EF4444"/>
      <path d="M106 138 Q180 34 254 138 Z" fill="#F8FAFC"/>
      <path d="M144 138 Q180 42 216 138 Z" fill="#EF4444"/>
      <rect x="176" y="42" width="8" height="14" rx="4" fill="#E2E8F0"/>
      <rect x="176" y="138" width="8" height="56" rx="4" fill="#F59E0B"/>
      <path d="M180 192 C180 214 150 214 150 194" fill="none" stroke="#F59E0B" stroke-width="8" stroke-linecap="round"/>
      <line x1="90" y1="36" x2="80" y2="56" stroke="#7DD3FC" stroke-width="4" stroke-linecap="round"/>
      <line x1="130" y1="24" x2="122" y2="42" stroke="#7DD3FC" stroke-width="4" stroke-linecap="round"/>
      <line x1="250" y1="26" x2="242" y2="46" stroke="#7DD3FC" stroke-width="4" stroke-linecap="round"/>
      <line x1="286" y1="48" x2="278" y2="66" stroke="#7DD3FC" stroke-width="4" stroke-linecap="round"/>
    `),
  },
  {
    id: 'gs-pisang',
    category: 'Buah',
    hint: 'Buah kuning melengkung, favorit monyet & sarapan',
    answer: 'Pisang',
    acceptedAnswers: ['pisang', 'buah pisang', 'banana'],
    svg: wrapSvg('#14532D', '#052E16', `
      <path d="M84 166 C140 218 250 196 278 92 C282 76 266 72 258 84 C236 132 162 172 98 148 C82 142 74 156 84 166 Z" fill="#FACC15" stroke="#CA8A04" stroke-width="4"/>
      <path d="M108 158 C166 184 232 152 258 98" fill="none" stroke="#FEF08A" stroke-width="7" stroke-linecap="round" opacity="0.7"/>
      <rect x="268" y="64" width="14" height="22" rx="4" transform="rotate(24 275 75)" fill="#78350F"/>
      <circle cx="88" cy="158" r="5" fill="#78350F"/>
    `),
  },
  {
    id: 'gs-pesawat',
    category: 'Transportasi',
    hint: 'Kendaraan terbang yang membawa wisatawan ke Lombok',
    answer: 'Pesawat',
    acceptedAnswers: ['pesawat', 'pesawat terbang', 'kapal terbang', 'airplane', 'plane'],
    svg: wrapSvg('#0284C7', '#1E3A8A', `
      <ellipse cx="78" cy="66" rx="34" ry="16" fill="#FFFFFF" opacity="0.65"/>
      <ellipse cx="102" cy="58" rx="22" ry="14" fill="#FFFFFF" opacity="0.65"/>
      <ellipse cx="278" cy="186" rx="42" ry="16" fill="#FFFFFF" opacity="0.5"/>
      <g transform="rotate(-14 180 124)">
        <ellipse cx="184" cy="124" rx="92" ry="18" fill="#F8FAFC"/>
        <path d="M110 116 L90 78 L112 78 L138 112 Z" fill="#EF4444"/>
        <path d="M174 126 L132 178 L156 178 L210 126 Z" fill="#CBD5E1"/>
        <path d="M174 114 L144 68 L166 68 L210 114 Z" fill="#E2E8F0"/>
        <circle cx="240" cy="119" r="5" fill="#0EA5E9"/>
        <circle cx="222" cy="119" r="4" fill="#38BDF8"/>
        <circle cx="204" cy="119" r="4" fill="#38BDF8"/>
        <circle cx="186" cy="119" r="4" fill="#38BDF8"/>
        <circle cx="168" cy="119" r="4" fill="#38BDF8"/>
        <circle cx="150" cy="119" r="4" fill="#38BDF8"/>
      </g>
    `),
  },
  {
    id: 'gs-lampu',
    category: 'Benda',
    hint: 'Menyala terang di kamar dan koridor hotel',
    answer: 'Lampu',
    acceptedAnswers: ['lampu', 'bohlam', 'lampu pijar', 'lamp', 'bulb'],
    svg: wrapSvg('#1E1B4B', '#0F172A', `
      <circle cx="180" cy="108" r="76" fill="#FDE047" opacity="0.18"/>
      <line x1="180" y1="16" x2="180" y2="34" stroke="#FDE047" stroke-width="6" stroke-linecap="round"/>
      <line x1="100" y1="54" x2="114" y2="68" stroke="#FDE047" stroke-width="6" stroke-linecap="round"/>
      <line x1="260" y1="54" x2="246" y2="68" stroke="#FDE047" stroke-width="6" stroke-linecap="round"/>
      <line x1="82" y1="112" x2="102" y2="112" stroke="#FDE047" stroke-width="6" stroke-linecap="round"/>
      <line x1="278" y1="112" x2="258" y2="112" stroke="#FDE047" stroke-width="6" stroke-linecap="round"/>
      <path d="M180 48 C142 48 124 76 124 106 C124 128 142 142 150 158 L210 158 C218 142 236 128 236 106 C236 76 218 48 180 48 Z" fill="#FDE047"/>
      <path d="M162 154 L162 118 Q180 100 198 118 L198 154" fill="none" stroke="#B45309" stroke-width="4"/>
      <rect x="150" y="158" width="60" height="14" rx="5" fill="#94A3B8"/>
      <rect x="154" y="176" width="52" height="12" rx="5" fill="#64748B"/>
      <rect x="164" y="192" width="32" height="10" rx="5" fill="#475569"/>
    `),
  },
  {
    id: 'gs-kamera',
    category: 'Elektronik',
    hint: 'Dipakai untuk foto inspeksi kamar atau dokumentasi tamu',
    answer: 'Kamera',
    acceptedAnswers: ['kamera', 'camera'],
    svg: wrapSvg('#312E81', '#0F172A', `
      <rect x="116" y="64" width="66" height="24" rx="8" fill="#475569"/>
      <rect x="236" y="72" width="28" height="14" rx="4" fill="#EF4444"/>
      <rect x="74" y="84" width="212" height="114" rx="18" fill="#1E293B" stroke="#94A3B8" stroke-width="4"/>
      <circle cx="180" cy="141" r="42" fill="#0F172A" stroke="#CBD5E1" stroke-width="7"/>
      <circle cx="180" cy="141" r="24" fill="#0EA5E9"/>
      <circle cx="180" cy="141" r="11" fill="#082F49"/>
      <circle cx="170" cy="130" r="6" fill="#FFFFFF" opacity="0.8"/>
      <circle cx="252" cy="108" r="8" fill="#FDE047"/>
    `),
  },
  {
    id: 'gs-kue',
    category: 'Makanan',
    hint: 'Hidangan manis saat perayaan ulang tahun tamu',
    answer: 'Kue Ulang Tahun',
    acceptedAnswers: ['kue', 'kue ulang tahun', 'tart', 'kue tart', 'cake', 'birthday cake', 'roti tart'],
    svg: wrapSvg('#831843', '#3B0764', `
      <ellipse cx="180" cy="196" rx="112" ry="16" fill="#E2E8F0"/>
      <rect x="94" y="136" width="172" height="58" rx="10" fill="#F472B6"/>
      <rect x="94" y="160" width="172" height="14" fill="#FEF08A"/>
      <path d="M94 142 Q114 166 136 142 Q158 166 180 142 Q202 166 224 142 Q246 166 266 142 L266 126 Q266 116 254 116 L106 116 Q94 116 94 126 Z" fill="#FFFFFF"/>
      <rect x="174" y="76" width="12" height="40" rx="3" fill="#38BDF8"/>
      <rect x="142" y="84" width="12" height="32" rx="3" fill="#FDE047"/>
      <rect x="206" y="84" width="12" height="32" rx="3" fill="#4ADE80"/>
      <ellipse cx="180" cy="64" rx="8" ry="12" fill="#F97316"/>
      <ellipse cx="180" cy="67" rx="4" ry="7" fill="#FEF08A"/>
      <ellipse cx="148" cy="72" rx="7" ry="10" fill="#F97316"/>
      <ellipse cx="212" cy="72" rx="7" ry="10" fill="#F97316"/>
    `),
  },
  {
    id: 'gs-gitar',
    category: 'Musik',
    hint: 'Alat musik petik pengiring akustik di restoran/lounge',
    answer: 'Gitar',
    acceptedAnswers: ['gitar', 'gitar akustik', 'guitar'],
    svg: wrapSvg('#7C2D12', '#1C1917', `
      <g transform="rotate(-32 180 125)">
        <rect x="170" y="22" width="16" height="114" rx="4" fill="#92400E"/>
        <rect x="164" y="14" width="28" height="24" rx="6" fill="#451A03"/>
        <circle cx="178" cy="140" r="32" fill="#D97706"/>
        <circle cx="178" cy="176" r="42" fill="#D97706"/>
        <circle cx="178" cy="150" r="14" fill="#451A03" stroke="#FEF08A" stroke-width="3"/>
        <rect x="164" y="182" width="28" height="8" rx="3" fill="#451A03"/>
        <line x1="173" y1="22" x2="173" y2="182" stroke="#FEF3C7" stroke-width="1.5"/>
        <line x1="178" y1="22" x2="178" y2="182" stroke="#FEF3C7" stroke-width="1.5"/>
        <line x1="183" y1="22" x2="183" y2="182" stroke="#FEF3C7" stroke-width="1.5"/>
      </g>
    `),
  },
  {
    id: 'gs-bantal',
    category: 'Kamar Hotel',
    hint: 'Pasangan kasur agar tidur tamu makin nyenyak',
    answer: 'Bantal',
    acceptedAnswers: ['bantal', 'bantal tidur', 'pillow'],
    svg: wrapSvg('#1E3A8A', '#0B1D39', `
      <path d="M64 110 C64 78 96 64 180 68 C264 64 296 78 296 110 C292 146 296 170 282 184 C252 194 108 194 78 184 C64 170 68 146 64 110 Z" fill="#F8FAFC" stroke="#CBD5E1" stroke-width="4"/>
      <path d="M98 106 Q180 126 262 106" fill="none" stroke="#CBD5E1" stroke-width="4" stroke-linecap="round"/>
      <path d="M108 156 Q180 170 252 156" fill="none" stroke="#E2E8F0" stroke-width="4" stroke-linecap="round"/>
      <circle cx="88" cy="88" r="10" fill="#E2E8F0" opacity="0.6"/>
      <circle cx="272" cy="88" r="10" fill="#E2E8F0" opacity="0.6"/>
    `),
  },
  {
    id: 'gs-sepeda',
    category: 'Transportasi',
    hint: 'Kendaraan roda dua yang dikayuh tanpa mesin',
    answer: 'Sepeda',
    acceptedAnswers: ['sepeda', 'sepeda ontel', 'bicycle', 'bike'],
    svg: wrapSvg('#0F766E', '#042F2E', `
      <circle cx="104" cy="162" r="38" fill="none" stroke="#F8FAFC" stroke-width="7"/>
      <circle cx="256" cy="162" r="38" fill="none" stroke="#F8FAFC" stroke-width="7"/>
      <circle cx="104" cy="162" r="6" fill="#FDE047"/>
      <circle cx="256" cy="162" r="6" fill="#FDE047"/>
      <path d="M104 162 L152 104 L224 104 L170 162 Z" fill="none" stroke="#F59E0B" stroke-width="8" stroke-linejoin="round"/>
      <line x1="256" y1="162" x2="218" y2="82" stroke="#F59E0B" stroke-width="8" stroke-linecap="round"/>
      <line x1="204" y1="80" x2="236" y2="80" stroke="#F8FAFC" stroke-width="7" stroke-linecap="round"/>
      <line x1="152" y1="104" x2="146" y2="84" stroke="#F59E0B" stroke-width="7" stroke-linecap="round"/>
      <line x1="130" y1="84" x2="162" y2="84" stroke="#1E293B" stroke-width="8" stroke-linecap="round"/>
    `),
  },
  {
    id: 'gs-jam',
    category: 'Benda',
    hint: 'Menunjukkan waktu shift masuk dan jam istirahat',
    answer: 'Jam Dinding',
    acceptedAnswers: ['jam', 'jam dinding', 'jam bulat', 'clock', 'wall clock'],
    svg: wrapSvg('#334155', '#0F172A', `
      <circle cx="180" cy="120" r="82" fill="#EAB308"/>
      <circle cx="180" cy="120" r="70" fill="#F8FAFC"/>
      <line x1="180" y1="58" x2="180" y2="70" stroke="#0F172A" stroke-width="6" stroke-linecap="round"/>
      <line x1="180" y1="170" x2="180" y2="182" stroke="#0F172A" stroke-width="6" stroke-linecap="round"/>
      <line x1="118" y1="120" x2="130" y2="120" stroke="#0F172A" stroke-width="6" stroke-linecap="round"/>
      <line x1="230" y1="120" x2="242" y2="120" stroke="#0F172A" stroke-width="6" stroke-linecap="round"/>
      <line x1="180" y1="120" x2="180" y2="80" stroke="#0F172A" stroke-width="7" stroke-linecap="round"/>
      <line x1="180" y1="120" x2="218" y2="132" stroke="#EF4444" stroke-width="5" stroke-linecap="round"/>
      <circle cx="180" cy="120" r="8" fill="#0F172A"/>
    `),
  },
  {
    id: 'gs-nanas',
    category: 'Buah',
    hint: 'Buah tropis bersisik kuning dengan mahkota daun hijau',
    answer: 'Nanas',
    acceptedAnswers: ['nanas', 'buah nanas', 'pineapple'],
    svg: wrapSvg('#065F46', '#022C22', `
      <path d="M180 28 L164 82 L196 82 Z" fill="#22C55E"/>
      <path d="M148 44 L158 88 L178 80 Z" fill="#16A34A"/>
      <path d="M212 44 L202 88 L182 80 Z" fill="#16A34A"/>
      <path d="M132 62 L152 94 L166 84 Z" fill="#15803D"/>
      <path d="M228 62 L208 94 L194 84 Z" fill="#15803D"/>
      <ellipse cx="180" cy="148" rx="48" ry="62" fill="#F59E0B" stroke="#B45309" stroke-width="4"/>
      <path d="M144 114 L216 182 M134 140 L198 202 M162 96 L226 156 M216 114 L144 182 M226 140 L162 202 M198 96 L134 156" stroke="#B45309" stroke-width="3" opacity="0.65"/>
    `),
  },
  {
    id: 'gs-gunung',
    category: 'Alam',
    hint: 'Pemandangan tinggi khas Pulau Lombok (seperti Rinjani)',
    answer: 'Gunung',
    acceptedAnswers: ['gunung', 'gunung berapi', 'gunung rinjani', 'rinjani', 'mountain'],
    svg: wrapSvg('#38BDF8', '#0284C7', `
      <circle cx="282" cy="56" r="24" fill="#FDE047"/>
      <path d="M22 216 L124 88 L226 216 Z" fill="#334155"/>
      <path d="M114 216 L216 62 L338 216 Z" fill="#1E293B"/>
      <path d="M190 100 L216 62 L246 104 L228 96 L216 112 L204 94 Z" fill="#F8FAFC"/>
      <path d="M104 114 L124 88 L146 116 L132 108 L122 122 Z" fill="#E2E8F0"/>
      <rect x="0" y="210" width="360" height="30" fill="#16A34A"/>
    `),
  },
  {
    id: 'gs-kapal',
    category: 'Transportasi',
    hint: 'Alat transportasi laut menuju Pulau Gili',
    answer: 'Kapal',
    acceptedAnswers: ['kapal', 'perahu', 'kapal layar', 'boat', 'ship', 'perahu layar'],
    svg: wrapSvg('#0EA5E9', '#0369A1', `
      <circle cx="288" cy="52" r="22" fill="#FDE047"/>
      <rect x="176" y="42" width="8" height="112" fill="#78350F"/>
      <path d="M184 48 L266 138 L184 138 Z" fill="#F8FAFC"/>
      <path d="M174 62 L116 138 L174 138 Z" fill="#FEF08A"/>
      <path d="M84 152 L276 152 L248 192 L112 192 Z" fill="#991B1B"/>
      <path d="M0 192 Q45 178 90 192 T180 192 T270 192 T360 192 L360 240 L0 240 Z" fill="#1D4ED8"/>
      <path d="M0 206 Q45 194 90 206 T180 206 T270 206 T360 206 L360 240 L0 240 Z" fill="#1E40AF"/>
    `),
  },
  {
    id: 'gs-kacamata',
    category: 'Aksesoris',
    hint: 'Dipakai di wajah agar mata terlindungi dari silau matahari',
    answer: 'Kacamata',
    acceptedAnswers: ['kacamata', 'kacamata hitam', 'sunglasses', 'glasses'],
    svg: wrapSvg('#4F46E5', '#1E1B4B', `
      <path d="M46 112 L72 112" stroke="#F8FAFC" stroke-width="10" stroke-linecap="round"/>
      <path d="M288 112 L314 112" stroke="#F8FAFC" stroke-width="10" stroke-linecap="round"/>
      <rect x="68" y="88" width="96" height="68" rx="22" fill="#0F172A" stroke="#F8FAFC" stroke-width="8"/>
      <rect x="196" y="88" width="96" height="68" rx="22" fill="#0F172A" stroke="#F8FAFC" stroke-width="8"/>
      <path d="M164 112 Q180 96 196 112" fill="none" stroke="#F8FAFC" stroke-width="8" stroke-linecap="round"/>
      <line x1="86" y1="104" x2="112" y2="140" stroke="#38BDF8" stroke-width="5" stroke-linecap="round" opacity="0.65"/>
      <line x1="214" y1="104" x2="240" y2="140" stroke="#38BDF8" stroke-width="5" stroke-linecap="round" opacity="0.65"/>
    `),
  },
];

export function sanitizeSvgIllustration(raw: string): string | null {
  const s = typeof raw === 'string' ? raw.trim() : '';
  if (!s.includes('<svg') || !s.includes('</svg>')) return null;
  if (s.length > 16000) return null;
  const start = s.indexOf('<svg');
  const end = s.lastIndexOf('</svg>');
  if (start < 0 || end <= start) return null;
  let clean = s.slice(start, end + 6);
  // Strip any active/external vectors strictly
  clean = clean
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, '')
    .replace(/<image\b[^>]*>/gi, '')
    .replace(/<use\b[^>]*>/gi, '')
    .replace(/\bon[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript:/gi, '')
    .replace(/xlink:href\s*=\s*(?:"https?:[^"]*"|'https?:[^']*')/gi, '')
    .replace(/href\s*=\s*(?:"https?:[^"]*"|'https?:[^']*')/gi, '');
  if (!clean.includes('xmlns="http://www.w3.org/2000/svg"') && !clean.includes("xmlns='http://www.w3.org/2000/svg'")) {
    clean = clean.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
  }
  return clean;
}
