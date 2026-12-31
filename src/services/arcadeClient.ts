import { authFetch, getInMemoryAuthToken } from './authClient';

export type ArcadeGameType = 'uno' | 'trivia' | 'guess';
export type ArcadeRoomStatus = 'lobby' | 'playing' | 'finished';
export type UnoColor = 'red' | 'yellow' | 'green' | 'blue' | 'wild';

export interface UnoCardDto {
  id: string;
  color: UnoColor;
  value: string;
}

export interface ArcadeMealWindowDto {
  label: string;
  startTime: string;
  endTime: string;
}

export interface ArcadeAccessDto {
  allowed: boolean;
  reason?: string;
  isHotelNetwork: boolean;
  clientIp: string;
  currentTimeWita: string;
  currentDateWita: string;
  activeWindow?: string;
  windows: ArcadeMealWindowDto[];
}

export interface ArcadeLobbyRoomDto {
  code: string;
  game: ArcadeGameType;
  status: ArcadeRoomStatus;
  hostName: string;
  playerCount: number;
  optedInCount: number;
  minPlayers: number;
  maxPlayers: number;
  createdAt: string;
}

export interface ArcadeRoomPlayerDto {
  userId: string;
  name: string;
  department: string;
  optedIn: boolean;
  connected: boolean;
  score: number;
  cardCount: number;
  awardedPoints: number;
}

export interface ArcadeRoomDto {
  code: string;
  game: ArcadeGameType;
  hostUserId: string;
  status: ArcadeRoomStatus;
  minPlayers: number;
  maxPlayers: number;
  optedInCount: number;
  players: ArcadeRoomPlayerDto[];
  createdAt: string;
  updatedAt: string;
  invalidForLeaderboard: boolean;
  invalidReason?: string;
  antiFarmBlocked: boolean;
  serverNow: number;
  uno?: {
    topCard: UnoCardDto;
    activeColor: Exclude<UnoColor, 'wild'>;
    direction: 1 | -1;
    turnOrder: string[];
    currentTurnUserId: string;
    pendingDrawCount: number;
    hasDrawnThisTurn: boolean;
    drawnCardId?: string;
    unoCalledBy: string[];
    deckCount: number;
    lastActionText: string;
    winnerUserId?: string;
    placements: string[];
    myHand: UnoCardDto[];
    validCardIds: string[];
  };
  trivia?: {
    packKey: string;
    currentIndex: number;
    totalQuestions: number;
    phase: 'question' | 'reveal';
    roundStartedAt: number;
    roundEndsAt: number;
    revealEndsAt: number;
    question: {
      id: string;
      category: string;
      question: string;
      options: [string, string, string, string];
      correctIndex?: 0 | 1 | 2 | 3;
    } | null;
    myAnswer: {
      optionIndex: number;
      answeredAt: number;
      elapsedMs: number;
      correct: boolean;
      pointsEarned: number;
    } | null;
    answeredCount: number;
    answeredUserIds: string[];
    totals: Record<string, { score: number; correctCount: number }>;
    winnerUserId?: string;
  };
  guess?: {
    packKey: string;
    currentIndex: number;
    totalRounds: number;
    phase: 'guessing' | 'reveal';
    roundStartedAt: number;
    roundEndsAt: number;
    revealEndsAt: number;
    item: {
      id: string;
      category: string;
      hint: string;
      imageUrl: string;
      answer?: string;
    } | null;
    roundWinnerUserId?: string;
    roundWinnerName?: string;
    roundWinnerDept?: string;
    roundWinnerElapsedMs?: number;
    roundWinnerPoints?: number;
    feed: Array<{
      id: string;
      userId: string;
      name: string;
      department: string;
      text: string;
      correct: boolean;
      at: number;
    }>;
    totals: Record<string, { score: number; wins: number }>;
    winnerUserId?: string;
  };
}

export interface ArcadeScoreRowDto {
  rank: number;
  userId: string;
  name: string;
  department: string;
  points: number;
  wins: number;
  matchesPlayed: number;
  updatedAt: string;
  isMe: boolean;
}

export interface ArcadeChampionSlotDto {
  period: string;
  year: number;
  month: number;
  isCurrentMonth: boolean;
  champion: {
    period: string;
    year: number;
    month: number;
    userId: string;
    name: string;
    department: string;
    points: number;
    wins: number;
    matchesPlayed: number;
    finalizedAt: string;
  } | null;
}

export interface ArcadeLeaderboardDto {
  activeMonth: string;
  year: number;
  top10: ArcadeScoreRowDto[];
  myEntry: ArcadeScoreRowDto | null;
  champions12: ArcadeChampionSlotDto[];
  packInfo: {
    packKey: string;
    source: 'seed' | 'ai' | 'fallback';
    createdAt: string;
    expiresAt: string;
    triviaCount: number;
    guessCount: number;
  };
}

export interface ArcadeStateResponse {
  ok: boolean;
  access: ArcadeAccessDto;
  me: {
    userId: string;
    name: string;
    department: string;
  };
  lobbyRooms: ArcadeLobbyRoomDto[];
  activeRoom: ArcadeRoomDto | null;
  leaderboard: ArcadeLeaderboardDto;
  config: {
    mealWindows: ArcadeMealWindowDto[];
    hotelIpConfigured: boolean;
  };
}

async function readJson<T>(res: Response, fallback: string): Promise<T> {
  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) {
    throw new Error(data.error || fallback);
  }
  return data;
}

export async function fetchArcadeState(): Promise<ArcadeStateResponse> {
  const res = await authFetch('/api/arcade/state', { cache: 'no-store' });
  return readJson<ArcadeStateResponse>(res, 'Gagal memuat Break Arcade.');
}

export async function fetchArcadeLeaderboard(): Promise<ArcadeLeaderboardDto> {
  const res = await authFetch('/api/arcade/leaderboard', { cache: 'no-store' });
  const data = await readJson<{ leaderboard: ArcadeLeaderboardDto }>(
    res,
    'Gagal memuat papan skor.'
  );
  return data.leaderboard;
}

export async function createArcadeRoomApi(game: ArcadeGameType): Promise<ArcadeRoomDto> {
  const res = await authFetch('/api/arcade/rooms', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ game }),
  });
  const data = await readJson<{ room: ArcadeRoomDto }>(res, 'Gagal membuat room.');
  return data.room;
}

export async function joinArcadeRoomApi(code: string): Promise<ArcadeRoomDto> {
  const res = await authFetch('/api/arcade/rooms/join', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code: code.trim().toUpperCase() }),
  });
  const data = await readJson<{ room: ArcadeRoomDto }>(res, 'Gagal masuk ke room.');
  return data.room;
}

export async function toggleArcadeOptInApi(
  code: string,
  optedIn?: boolean
): Promise<ArcadeRoomDto> {
  const res = await authFetch(`/api/arcade/rooms/${encodeURIComponent(code)}/opt-in`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ optedIn }),
  });
  const data = await readJson<{ room: ArcadeRoomDto }>(res, 'Gagal ubah status siap.');
  return data.room;
}

export async function leaveArcadeRoomApi(code: string): Promise<void> {
  await authFetch(`/api/arcade/rooms/${encodeURIComponent(code)}/leave`, {
    method: 'POST',
  });
}

export async function startArcadeRoomApi(code: string): Promise<ArcadeRoomDto> {
  const res = await authFetch(`/api/arcade/rooms/${encodeURIComponent(code)}/start`, {
    method: 'POST',
  });
  const data = await readJson<{ room: ArcadeRoomDto }>(res, 'Gagal memulai game.');
  return data.room;
}

export async function fetchArcadeRoomApi(code: string): Promise<ArcadeRoomDto> {
  const res = await authFetch(`/api/arcade/rooms/${encodeURIComponent(code)}`, {
    cache: 'no-store',
  });
  const data = await readJson<{ room: ArcadeRoomDto }>(res, 'Room tidak ditemukan.');
  return data.room;
}

export async function sendUnoActionApi(
  code: string,
  action: {
    type: 'play' | 'draw' | 'pass' | 'call_uno';
    cardId?: string;
    chosenColor?: string;
  }
): Promise<ArcadeRoomDto> {
  const res = await authFetch(`/api/arcade/rooms/${encodeURIComponent(code)}/uno`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(action),
  });
  const data = await readJson<{ room: ArcadeRoomDto }>(res, 'Langkah UNO ditolak.');
  return data.room;
}

export async function sendTriviaAnswerApi(
  code: string,
  optionIndex: number
): Promise<ArcadeRoomDto> {
  const res = await authFetch(`/api/arcade/rooms/${encodeURIComponent(code)}/trivia`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ optionIndex }),
  });
  const data = await readJson<{ room: ArcadeRoomDto }>(res, 'Gagal kirim jawaban.');
  return data.room;
}

export async function sendGuessAttemptApi(
  code: string,
  text: string
): Promise<{ room: ArcadeRoomDto; correct: boolean; rateLimited?: boolean }> {
  const res = await authFetch(`/api/arcade/rooms/${encodeURIComponent(code)}/guess`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text }),
  });
  return readJson(res, 'Gagal kirim tebakan.');
}

export async function fetchArcadeConfigApi(): Promise<{
  hotelIpAllowlist: string[];
  mealWindows: ArcadeMealWindowDto[];
}> {
  const res = await authFetch('/api/arcade/config', { cache: 'no-store' });
  const data = await readJson<{
    config: { hotelIpAllowlist: string[]; mealWindows: ArcadeMealWindowDto[] };
  }>(res, 'Gagal memuat pengaturan Arcade.');
  return data.config;
}

export async function saveArcadeConfigApi(patch: {
  hotelIpAllowlist?: string[];
  mealWindows?: ArcadeMealWindowDto[];
}) {
  const res = await authFetch('/api/arcade/config', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  });
  return readJson(res, 'Gagal menyimpan pengaturan Arcade.');
}

export async function rotateArcadePackApi(): Promise<{
  rotated: boolean;
  packKey: string;
  source: string;
}> {
  const res = await authFetch('/api/arcade/packs/rotate', { method: 'POST' });
  return readJson(res, 'Gagal memperbarui pack soal/gambar.');
}

export function buildArcadeWsUrl(roomCode?: string): string {
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const url = new URL(`${proto}//${window.location.host}/api/arcade/ws`);
  const token = getInMemoryAuthToken();
  if (token) url.searchParams.set('token', token);
  if (roomCode) url.searchParams.set('room', roomCode);
  return url.toString();
}
