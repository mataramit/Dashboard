export type DailyInspirationType = 'quote' | 'pantun' | 'joke';

export interface DailyInspirationItem {
  type: DailyInspirationType;
  text: string;
  author?: string;
}

const DAILY_ITEMS: DailyInspirationItem[] = [
  // 1-3
  {
    type: 'quote',
    text: 'Senyum yang tulus mungkin terasa sederhana, tetapi bagi orang lain bisa menjadi alasan terbaik di hari mereka.',
  },
  {
    type: 'pantun',
    text: 'Pagi cerah di Kota Mataram,\nMentari terbit membawa sinar.\nBekerja tulus hati pun tenteram,\nRezeki lancar berkah pun besar.',
  },
  {
    type: 'joke',
    text: 'Kenapa kopi selalu lebih kuat daripada masalah kantor? Karena kalau belum ngopi, masalah kecil pun rasanya kayak ujian nasional.',
  },
  // 4-6
  {
    type: 'quote',
    text: 'Tidak perlu sempurna untuk memulai; cukup konsisten hari ini, dan versi terbaikmu akan mengikuti.',
  },
  {
    type: 'pantun',
    text: 'Jalan-jalan ke Pantai Senggigi,\nAngin sepoi menyejukkan jiwa.\nSemangat kerja dimulai pagi,\nHasil terbaik pasti terasa.',
  },
  {
    type: 'joke',
    text: 'Katanya uang tidak bisa membeli kebahagiaan. Tapi kalau melihat saldo bertambah sebelum akhir bulan, kok hati tiba-tiba tenang ya?',
  },
  // 7-9
  {
    type: 'quote',
    text: 'Lelah itu wajar, berhenti sebentar untuk bernapas itu sehat, yang penting esok tetap melangkah lagi.',
  },
  {
    type: 'pantun',
    text: 'Beli rujak di dekat taman,\nJangan lupa tambah kerupuk.\nSaling bantu sesama teman,\nKerja berat jadi tak terasa penat menumpuk.',
  },
  {
    type: 'joke',
    text: 'Perbedaan antara hari Senin dan hari Minggu itu tipis: keduanya punya 24 jam, cuma yang satu terasa seperti lari maraton tanpa minum.',
  },
  // 10-12
  {
    type: 'quote',
    text: 'Kualitas pelayanan terbaik lahir bukan dari tugas yang berat, melainkan dari perhatian pada hal-hal kecil.',
  },
  {
    type: 'pantun',
    text: 'Gunung Rinjani gagah menjulang,\nAwan putih menyapa puncak.\nNiat baik janganlah hilang,\nKesuksesan pasti menghampiri kelak.',
  },
  {
    type: 'joke',
    text: 'Rapat yang baik itu seperti es kopi susu: singkat, jelas, tidak bikin ngantuk, dan ada hasilnya di akhir.',
  },
  // 13-15
  {
    type: 'quote',
    text: 'Hari ini mungkin tidak mudah, tapi kamu sudah melewati banyak hari sulit sebelumnya dan tetap berdiri di sini.',
  },
  {
    type: 'pantun',
    text: 'Kain tenun indah warnanya,\nDipakai rapi di hari raya.\nTetap sabar dalam bekerja,\nSemua lelah ada hasilnya.',
  },
  {
    type: 'joke',
    text: 'Kenapa kalender selalu terlihat sedih? Karena hari-harinya selalu dihitung, tapi liburnya cuma sedikit.',
  },
  // 16-18
  {
    type: 'quote',
    text: 'Keberhasilan tim bukan tentang siapa yang paling menonjol, melainkan siapa yang saling menguatkan saat sibuk.',
  },
  {
    type: 'pantun',
    text: 'Burung camar terbang ke pantai,\nSinggah sebentar di atas batu.\nKerja bersama terasa santai,\nAsal kompak dan saling bantu.',
  },
  {
    type: 'joke',
    text: 'Jangan pernah menilai orang dari penampilannya. Bisa saja dia terlihat santai di lobby, padahal otaknya sedang mengingat 12 nomor kamar sekaligus.',
  },
  // 19-21
  {
    type: 'quote',
    text: 'Sikap positif tidak menghapus tantangan, tetapi membuat kita selalu menemukan jalan keluar di tengahnya.',
  },
  {
    type: 'pantun',
    text: 'Minum teh hangat di waktu pagi,\nDitemani pisang goreng yang renyah.\nJangan takut mencoba lagi,\nKegagalan itu guru yang ramah.',
  },
  {
    type: 'joke',
    text: 'Alarm pagi itu aneh: sudah dipasang 5 kali tiap 5 menit, yang bangun pertama tetap saja orang sebelah.',
  },
  // 22-24
  {
    type: 'quote',
    text: 'Jangan membandingkan langkahmu dengan orang lain; setiap orang punya ritme, cerita, dan waktunya sendiri.',
  },
  {
    type: 'pantun',
    text: 'Pergi ke pasar membeli melati,\nWanginya semerbak di ruang tamu.\nBerbuat baik dengan setulus hati,\nKebaikan akan kembali padamu.',
  },
  {
    type: 'joke',
    text: 'Kenapa password Wi-Fi sering ditanya tamu lebih cepat daripada nama resepsionis? Karena sinyal bikin hati tenang sebelum check-in selesai.',
  },
  // 25-27
  {
    type: 'quote',
    text: 'Disiplin kecil yang dilakukan setiap hari jauh lebih kuat daripada semangat besar yang hanya muncul sesekali.',
  },
  {
    type: 'pantun',
    text: 'Pohon kelapa di pinggir kali,\nBuahnya segar pelepas dahaga.\nSenyum ramah setiap hari,\nMembuat suasana kerja penuh bahagia.',
  },
  {
    type: 'joke',
    text: 'Di dunia kerja ada dua tipe orang: yang bilang "bentar ya, 5 menit lagi" dan yang percaya kalau itu benar-benar 5 menit.',
  },
  // 28-30
  {
    type: 'quote',
    text: 'Rasa syukur mengubah apa yang kita miliki saat ini menjadi cukup — dan membuat hati jauh lebih ringan.',
  },
  {
    type: 'pantun',
    text: 'Langit biru berhias pelangi,\nSungguh elok dipandang mata.\nJangan lupa berterima kasih hari ini,\nUntuk sehat dan kesempatan yang ada.',
  },
  {
    type: 'joke',
    text: 'Kenapa charger HP selalu terasa lebih pendek waktu kita rebahan? Karena fisika tidak pernah memihak orang yang sedang malas bangun.',
  },
  // 31-33
  {
    type: 'quote',
    text: 'Kesabaran adalah bentuk kepercayaan bahwa segala sesuatu yang dikerjakan dengan baik akan berbuah pada waktunya.',
  },
  {
    type: 'pantun',
    text: 'Anak kecil bermain layangan,\nBenang ditarik setinggi awan.\nJaga kesehatan jaga pikiran,\nSupaya kuat jalani pekerjaan.',
  },
  {
    type: 'joke',
    text: 'Kata dokter jangan begadang. Tapi kalau kerjaan baru datang jam 11 malam, itu namanya menguji ketahanan mental sambil ditemani mi instan.',
  },
  // 34-36
  {
    type: 'quote',
    text: 'Orang hebat bukan yang tidak pernah salah, melainkan yang cepat belajar, memperbaiki, dan tetap rendah hati.',
  },
  {
    type: 'pantun',
    text: 'Bunga mawar di dalam pot,\nDisiram pagi agar berseri.\nJangan terlalu banyak bersungut,\nLebih baik fokus perbaiki diri.',
  },
  {
    type: 'joke',
    text: 'Kenapa kaca spion lebih kecil daripada kaca depan? Supaya kita fokus melihat ke depan, bukan terus-terusan mengingat shift kemarin.',
  },
  // 37-39
  {
    type: 'quote',
    text: 'Beristirahat bukan berarti mundur; bahkan ombak pun menarik diri sebentar sebelum datang lebih kuat.',
  },
  {
    type: 'pantun',
    text: 'Hujan turun membasahi bumi,\nUdara sejuk terasa damai.\nKerjakan tugas setulus hati,\nSemoga hari ini tuntas dan selesai.',
  },
  {
    type: 'joke',
    text: 'Ketika seseorang bilang "nanti saya kabari ya", itu bisa berarti 10 menit lagi atau sampai kita sudah ganti kalender tahun baru.',
  },
  // 40-42
  {
    type: 'quote',
    text: 'Kebaikan yang kamu berikan tanpa banyak suara sering kali meninggalkan kesan paling dalam di ingatan orang lain.',
  },
  {
    type: 'pantun',
    text: 'Petik mangga di halaman rumah,\nRasanya manis campur sedikit asam.\nJangan biarkan wajah tampak gundah,\nTersenyumlah manis sepanjang malam.',
  },
  {
    type: 'joke',
    text: 'Kenapa laptop kalau diminta cepat malah lemot? Karena dia juga butuh waktu untuk memproses betapa banyak tab yang tidak kamu tutup.',
  },
  // 43-45
  {
    type: 'quote',
    text: 'Fokus pada apa yang bisa kamu kendalikan hari ini, dan lepaskan kekhawatiran atas hal-hal di luar jangkauanmu.',
  },
  {
    type: 'pantun',
    text: 'Perahu layar menuju pulau,\nOmbak kecil tak jadi penghalang.\nBuang jauh pikiran galau,\nHari yang cerah menanti datang.',
  },
  {
    type: 'joke',
    text: 'Makan siang di meja kerja kadang bikin bingung: niatnya istirahat 30 menit, eh malah ikut baca pesan grup sampai selesai.',
  },
  // 46-48
  {
    type: 'quote',
    text: 'Setiap pagi adalah halaman kosong — kamu bebas menulis cerita yang lebih tenang, lebih rapi, dan lebih baik.',
  },
  {
    type: 'pantun',
    text: 'Makan siang nasi campur pedas,\nJangan lupa minum es kelapa.\nHadapi hari dengan lugas,\nDoa dan usaha jangan pernah lupa.',
  },
  {
    type: 'joke',
    text: 'Ada satu hukum alam yang pasti: begitu kamu duduk nyaman dan hendak minum teh hangat, tiba-tiba ada saja yang memanggil.',
  },
  // 49-51
  {
    type: 'quote',
    text: 'Keberanian terbesar sering kali sederhana: tetap ramah, jujur, dan bertanggung jawab meski tidak ada yang melihat.',
  },
  {
    type: 'pantun',
    text: 'Lampu taman menyala terang,\nMenerangi jalan di malam hari.\nMari bekerja dengan hati tenang,\nBerikan yang terbaik sepenuh hati.',
  },
  {
    type: 'joke',
    text: 'Kenapa pulpen sering hilang tanpa jejak? Karena dia punya mimpi besar untuk berkeliling dari meja satu ke meja lainnya.',
  },
  // 52-54
  {
    type: 'quote',
    text: 'Hal-hal baik membutuhkan proses; nikmati perjalanannya sembari terus merawat kualitas setiap langkah.',
  },
  {
    type: 'pantun',
    text: 'Air jernih mengalir pelan,\nIkan kecil berenang ceria.\nTetap jaga sopan dan senyuman,\nAgar berkah hadir sepanjang usia.',
  },
  {
    type: 'joke',
    text: 'Kata orang, "selesaikan yang mudah dulu". Masalahnya, begitu selesai yang mudah, jam istirahatnya juga sudah selesai.',
  },
  // 55-57
  {
    type: 'quote',
    text: 'Hargai setiap kemajuan kecil hari ini — perjalanan panjang selalu tersusun dari langkah-langkah sederhana.',
  },
  {
    type: 'pantun',
    text: 'Senja jingga di ujung barat,\nBurung pulang menuju sarang.\nBekerja jujur hati pun kuat,\nHidup tenang masa depan gemilang.',
  },
  {
    type: 'joke',
    text: 'Kenapa tombol "Snooze" diciptakan? Sebagai bukti nyata bahwa manusia selalu percaya diri bisa bangun 5 menit lagi — padahal tidak.',
  },
  // 58-60
  {
    type: 'quote',
    text: 'Suasana kerja yang hangat selalu dimulai dari satu orang yang memilih mendengarkan dan menghargai lebih dulu.',
  },
  {
    type: 'pantun',
    text: 'Daun pandan harum aromanya,\nDicampur santan jadi kue lezat.\nKalau hati lapang menerima,\nSemua pekerjaan terasa nikmat.',
  },
  {
    type: 'joke',
    text: 'Kalau hari ini terasa berat, ingat: bahkan printer saja sesekali butuh "Paper Jam" untuk minta perhatian dan dielus sebentar.',
  },
];

export function getWitaDateKey(date: Date = new Date()): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Makassar',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

export function getWitaDisplayDate(date: Date = new Date()): string {
  try {
    return new Intl.DateTimeFormat('id-ID', {
      timeZone: 'Asia/Makassar',
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(date);
  } catch {
    return getWitaDateKey(date);
  }
}

export function getDailyInspiration(date: Date = new Date()): {
  item: DailyInspirationItem;
  dateKey: string;
  dateLabel: string;
  typeLabel: string;
} {
  const dateKey = getWitaDateKey(date);
  const [y, m, d] = dateKey.split('-').map((n) => Number.parseInt(n, 10));
  const dayNumber = Math.floor(Date.UTC(y || 2026, (m || 1) - 1, d || 1) / 86_400_000);
  const index = ((dayNumber % DAILY_ITEMS.length) + DAILY_ITEMS.length) % DAILY_ITEMS.length;
  const item = DAILY_ITEMS[index];
  const typeLabel =
    item.type === 'quote'
      ? 'Kata Penyemangat'
      : item.type === 'pantun'
        ? 'Pantun Hari Ini'
        : 'Jokes Santai';

  return {
    item,
    dateKey,
    dateLabel: getWitaDisplayDate(date),
    typeLabel,
  };
}
