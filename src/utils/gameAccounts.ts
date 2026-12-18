import type { CatalogGame } from '../types/store';

export type ZoneInputMode = 'none' | 'numeric' | 'select';

export interface GameAccountRule {
  gameId: string;
  idLabel: string;
  idPattern: RegExp;
  idRuleHint: string;
  idErrorMessage: string;
  zoneMode: ZoneInputMode;
  zoneLabel?: string;
  zoneOptions?: string[];
  zonePattern?: RegExp;
  zoneRuleHint?: string;
  zoneErrorMessage?: string;
  supportsLiveLookupNote: string;
  formatTargetKey: (playerId: string, serverZone: string) => string;
}

const HOYO_SERVERS = ['Asia', 'America', 'Europe', 'TW / HK / MO'];
const WUWA_SERVERS = ['SEA', 'Asia', 'America', 'Europe', 'HMT'];
const ENDFIELD_SERVERS = ['Asia', 'Global', 'America', 'Europe'];

const HOYO_SERVER_CODES: Record<string, string> = {
  Asia: 'os_asia',
  America: 'os_usa',
  Europe: 'os_euro',
  'TW / HK / MO': 'os_cht',
};

export function getHoyoServerCode(zone: string): string {
  return HOYO_SERVER_CODES[zone.trim()] || zone.trim();
}

const GAME_ACCOUNT_RULES: Record<string, GameAccountRule> = {
  mlbb: {
    gameId: 'mlbb',
    idLabel: 'User ID Mobile Legends',
    idPattern: /^\d{5,15}$/,
    idRuleHint: 'Hanya angka 5–15 digit sesuai profil akun MLBB Anda.',
    idErrorMessage: 'User ID Mobile Legends harus berupa angka 5–15 digit tanpa huruf atau spasi.',
    zoneMode: 'numeric',
    zoneLabel: 'Zone ID (Angka dalam tanda kurung)',
    zonePattern: /^\d{3,6}$/,
    zoneRuleHint: 'Masukkan 3–6 digit angka Zone ID di samping User ID.',
    zoneErrorMessage: 'Zone ID Mobile Legends harus berupa angka 3–6 digit.',
    supportsLiveLookupNote: 'Target dikirim langsung ke User ID + Zone ID Moonton Anda.',
    formatTargetKey: (id, zone) => `${id.trim()}${zone.trim()}`,
  },
  'magic-chess-go-go': {
    gameId: 'magic-chess-go-go',
    idLabel: 'User ID Magic Chess: Go Go',
    idPattern: /^\d{5,15}$/,
    idRuleHint: 'Hanya angka 5–15 digit sesuai profil Magic Chess: Go Go.',
    idErrorMessage: 'User ID Magic Chess: Go Go harus berupa angka 5–15 digit.',
    zoneMode: 'numeric',
    zoneLabel: 'Zone ID',
    zonePattern: /^\d{3,6}$/,
    zoneRuleHint: 'Masukkan 3–6 digit angka Zone ID akun Anda.',
    zoneErrorMessage: 'Zone ID harus berupa angka 3–6 digit.',
    supportsLiveLookupNote: 'Target dikirim langsung ke User ID + Zone ID Magic Chess: Go Go.',
    formatTargetKey: (id, zone) => `${id.trim()}${zone.trim()}`,
  },
  'free-fire': {
    gameId: 'free-fire',
    idLabel: 'Player ID Free Fire',
    idPattern: /^\d{6,15}$/,
    idRuleHint: 'Hanya angka 6–15 digit dari halaman profil Free Fire.',
    idErrorMessage: 'Player ID Free Fire harus berupa angka 6–15 digit.',
    zoneMode: 'none',
    supportsLiveLookupNote: 'Diamond masuk langsung ke Player ID Garena Free Fire Anda.',
    formatTargetKey: (id) => id.trim(),
  },
  'pubg-mobile': {
    gameId: 'pubg-mobile',
    idLabel: 'Character ID PUBG Mobile',
    idPattern: /^\d{6,15}$/,
    idRuleHint: 'Hanya angka 6–15 digit Character ID di profil lobi PUBG Mobile.',
    idErrorMessage: 'Character ID PUBG Mobile harus berupa angka 6–15 digit.',
    zoneMode: 'none',
    supportsLiveLookupNote: 'UC masuk langsung ke Character ID PUBG Mobile tujuan.',
    formatTargetKey: (id) => id.trim(),
  },
  valorant: {
    gameId: 'valorant',
    idLabel: 'Riot ID & Tagline',
    idPattern: /^[^#\s][^#]{0,23}#[A-Za-z0-9]{2,8}$/,
    idRuleHint: 'Wajib menyertakan tanda # dan Tag (contoh: AlfaPro#ID1).',
    idErrorMessage: 'Format Riot ID Valorant wajib menyertakan tagar #, contoh: AlfaPro#ID1.',
    zoneMode: 'none',
    supportsLiveLookupNote: 'Valorant Points dikirim langsung ke Riot ID tujuan.',
    formatTargetKey: (id) => id.trim(),
  },
  'lol-wild-rift': {
    gameId: 'lol-wild-rift',
    idLabel: 'Riot ID & Tagline',
    idPattern: /^[^#\s][^#]{0,23}#[A-Za-z0-9]{2,8}$/,
    idRuleHint: 'Wajib menyertakan tanda # dan Tag (contoh: Summoner#ID26).',
    idErrorMessage: 'Format Riot ID Wild Rift wajib menyertakan tagar #, contoh: Summoner#ID26.',
    zoneMode: 'none',
    supportsLiveLookupNote: 'Wild Cores dikirim langsung ke Riot ID Wild Rift Anda.',
    formatTargetKey: (id) => id.trim(),
  },
  'genshin-impact': {
    gameId: 'genshin-impact',
    idLabel: 'UID Genshin Impact',
    idPattern: /^\d{8,12}$/,
    idRuleHint: 'Angka UID 8–12 digit di pojok kanan bawah layar game.',
    idErrorMessage: 'UID Genshin Impact harus berupa angka 8–12 digit.',
    zoneMode: 'select',
    zoneLabel: 'Server Akun',
    zoneOptions: HOYO_SERVERS,
    zoneRuleHint: 'Pilih server tempat karakter Anda berada.',
    zoneErrorMessage: 'Pilih Server Genshin Impact Anda.',
    supportsLiveLookupNote: 'Genesis Crystals/Welkin masuk langsung ke UID & Server HoYoverse Anda.',
    formatTargetKey: (id, zone) => `${id.trim()}|${HOYO_SERVER_CODES[zone.trim()] || zone.trim()}`,
  },
  'honkai-star-rail': {
    gameId: 'honkai-star-rail',
    idLabel: 'UID Honkai: Star Rail',
    idPattern: /^\d{8,12}$/,
    idRuleHint: 'Angka UID 8–12 digit di pojok kiri bawah layar atau menu Phone.',
    idErrorMessage: 'UID Honkai: Star Rail harus berupa angka 8–12 digit.',
    zoneMode: 'select',
    zoneLabel: 'Server Akun',
    zoneOptions: HOYO_SERVERS,
    zoneRuleHint: 'Pilih server akun HSR Anda (umumnya Asia).',
    zoneErrorMessage: 'Pilih Server Honkai: Star Rail Anda.',
    supportsLiveLookupNote: 'Oneiric Shard/Supply Pass masuk langsung ke UID & Server HSR Anda.',
    formatTargetKey: (id, zone) => `${id.trim()}|${HOYO_SERVER_CODES[zone.trim()] || zone.trim()}`,
  },
  'zenless-zone-zero': {
    gameId: 'zenless-zone-zero',
    idLabel: 'UID Zenless Zone Zero',
    idPattern: /^\d{8,12}$/,
    idRuleHint: 'Angka UID 8–12 digit dari menu profil New Eridu.',
    idErrorMessage: 'UID Zenless Zone Zero harus berupa angka 8–12 digit.',
    zoneMode: 'select',
    zoneLabel: 'Server Akun',
    zoneOptions: HOYO_SERVERS,
    zoneRuleHint: 'Pilih server akun ZZZ Anda (umumnya Asia).',
    zoneErrorMessage: 'Pilih Server Zenless Zone Zero Anda.',
    supportsLiveLookupNote: 'Monochrome/Membership masuk langsung ke UID & Server ZZZ Anda.',
    formatTargetKey: (id, zone) => `${id.trim()}|${HOYO_SERVER_CODES[zone.trim()] || zone.trim()}`,
  },
  'wuthering-waves': {
    gameId: 'wuthering-waves',
    idLabel: 'UID Wuthering Waves',
    idPattern: /^\d{7,12}$/,
    idRuleHint: 'Angka UID 7–12 digit di pojok kanan bawah layar.',
    idErrorMessage: 'UID Wuthering Waves harus berupa angka 7–12 digit.',
    zoneMode: 'select',
    zoneLabel: 'Server Akun',
    zoneOptions: WUWA_SERVERS,
    zoneRuleHint: 'Pilih server Rover Anda (umumnya SEA / Asia).',
    zoneErrorMessage: 'Pilih Server Wuthering Waves Anda.',
    supportsLiveLookupNote: 'Lunite masuk langsung ke UID & Server Kuro Games Anda.',
    formatTargetKey: (id, zone) => `${id.trim()}|${zone.trim()}`,
  },
  'arknights-endfield': {
    gameId: 'arknights-endfield',
    idLabel: 'UID Arknights: Endfield',
    idPattern: /^\d{7,15}$/,
    idRuleHint: 'Angka UID 7–15 digit dari profil akun Endfield.',
    idErrorMessage: 'UID Arknights: Endfield harus berupa angka 7–15 digit.',
    zoneMode: 'select',
    zoneLabel: 'Server Akun',
    zoneOptions: ENDFIELD_SERVERS,
    zoneRuleHint: 'Pilih server tempat akun Endfield Anda terdaftar.',
    zoneErrorMessage: 'Pilih Server Arknights: Endfield Anda.',
    supportsLiveLookupNote: 'Origeometry/Pass masuk langsung ke UID & Server Gryphline Anda.',
    formatTargetKey: (id, zone) => `${id.trim()}|${zone.trim()}`,
  },
  'delta-force': {
    gameId: 'delta-force',
    idLabel: 'Player UID Delta Force',
    idPattern: /^\d{6,16}$/,
    idRuleHint: 'Angka UID 6–16 digit dari profil Delta Force.',
    idErrorMessage: 'Player UID Delta Force harus berupa angka 6–16 digit.',
    zoneMode: 'none',
    supportsLiveLookupNote: 'Delta Coins masuk langsung ke Player UID Delta Force Anda.',
    formatTargetKey: (id) => id.trim(),
  },
  'fc-mobile': {
    gameId: 'fc-mobile',
    idLabel: 'UID EA Sports FC Mobile',
    idPattern: /^\d{6,16}$/,
    idRuleHint: 'Angka UID 6–16 digit di menu Pengaturan FC Mobile.',
    idErrorMessage: 'UID FC Mobile harus berupa angka 6–16 digit.',
    zoneMode: 'none',
    supportsLiveLookupNote: 'FC Points dikirim langsung ke UID EA Sports FC Mobile Anda.',
    formatTargetKey: (id) => id.trim(),
  },
  'blood-strike': {
    gameId: 'blood-strike',
    idLabel: 'Player ID Blood Strike',
    idPattern: /^\d{6,16}$/,
    idRuleHint: 'Angka Player ID 6–16 digit di pojok kiri atas lobi.',
    idErrorMessage: 'Player ID Blood Strike harus berupa angka 6–16 digit.',
    zoneMode: 'none',
    supportsLiveLookupNote: 'Gold masuk langsung ke Player ID NetEase Blood Strike Anda.',
    formatTargetKey: (id) => id.trim(),
  },
  'arena-breakout': {
    gameId: 'arena-breakout',
    idLabel: 'Player ID Arena Breakout',
    idPattern: /^\d{6,16}$/,
    idRuleHint: 'Angka Player ID 6–16 digit dari profil Arena Breakout.',
    idErrorMessage: 'Player ID Arena Breakout harus berupa angka 6–16 digit.',
    zoneMode: 'none',
    supportsLiveLookupNote: 'Bonds dikirim langsung ke Player ID Arena Breakout Anda.',
    formatTargetKey: (id) => id.trim(),
  },
  efootball: {
    gameId: 'efootball',
    idLabel: 'User ID eFootball 2026',
    idPattern: /^[A-Za-z0-9\-]{6,24}$/,
    idRuleHint: 'Salin dari Extras > User Information > User Details (contoh: ASAA-123-456-789).',
    idErrorMessage: 'User ID eFootball harus 6–24 karakter huruf/angka/tanda hubung.',
    zoneMode: 'none',
    supportsLiveLookupNote: 'eFootball Coins diproses sesuai ID Pengguna Konami Anda.',
    formatTargetKey: (id) => id.trim().toUpperCase(),
  },
  'honor-of-kings': {
    gameId: 'honor-of-kings',
    idLabel: 'Player UID Honor of Kings',
    idPattern: /^\d{6,16}$/,
    idRuleHint: 'Angka Player UID 6–16 digit di menu Profil / Pengaturan game.',
    idErrorMessage: 'Player UID Honor of Kings harus berupa angka 6–16 digit.',
    zoneMode: 'none',
    supportsLiveLookupNote: 'Tokens masuk langsung ke Player UID Honor of Kings Anda.',
    formatTargetKey: (id) => id.trim(),
  },
  'cod-mobile': {
    gameId: 'cod-mobile',
    idLabel: 'OpenID Call of Duty: Mobile',
    idPattern: /^\d{8,20}$/,
    idRuleHint: 'Angka OpenID 8–20 digit dari menu Settings > Legal & Privacy.',
    idErrorMessage: 'OpenID COD Mobile harus berupa angka 8–20 digit.',
    zoneMode: 'none',
    supportsLiveLookupNote: 'CP masuk langsung ke OpenID Garena COD Mobile Anda.',
    formatTargetKey: (id) => id.trim(),
  },
  roblox: {
    gameId: 'roblox',
    idLabel: 'Username Roblox',
    idPattern: /^[A-Za-z0-9_]{3,20}$/,
    idRuleHint: 'Masukkan Username asli Roblox (3–20 huruf/angka/underscore), bukan Display Name.',
    idErrorMessage: 'Username Roblox harus 3–20 karakter huruf, angka, atau underscore tanpa spasi.',
    zoneMode: 'none',
    supportsLiveLookupNote: 'Username dicek langsung ke server resmi Roblox sebelum pembayaran.',
    formatTargetKey: (id) => id.trim(),
  },
  'steam-wallet': {
    gameId: 'steam-wallet',
    idLabel: 'Steam ID / Username Akun Steam',
    idPattern: /^[A-Za-z0-9_.\-@]{3,50}$/,
    idRuleHint: 'Kode voucher resmi Steam Wallet IDR akan dikirimkan khusus untuk akun Anda.',
    idErrorMessage: 'Masukkan Steam ID atau Username akun Steam yang valid (min. 3 karakter).',
    zoneMode: 'none',
    supportsLiveLookupNote: 'Kode Redeem resmi Steam Wallet IDR muncul di struk & WhatsApp setelah lunas.',
    formatTargetKey: (id) => id.trim(),
  },
};

export function getGameAccountRule(game: Pick<CatalogGame, 'id' | 'zoneRequired' | 'zoneLabel'>): GameAccountRule {
  const existing = GAME_ACCOUNT_RULES[game.id];
  if (existing) {
    return existing;
  }
  return {
    gameId: game.id,
    idLabel: 'User ID / Player ID',
    idPattern: /^[A-Za-z0-9_.\-#@]{3,50}$/,
    idRuleHint: 'Masukkan User ID akun game Anda dengan tepat tanpa spasi.',
    idErrorMessage: 'User ID minimal 3 karakter dan tanpa spasi.',
    zoneMode: game.zoneRequired ? 'numeric' : 'none',
    zoneLabel: game.zoneLabel || 'Zone / Server ID',
    zonePattern: game.zoneRequired ? /^[A-Za-z0-9_\-\s]{1,30}$/ : undefined,
    zoneErrorMessage: 'Masukkan Zone / Server ID akun game Anda.',
    supportsLiveLookupNote: 'Target akun dicatat sesuai ID yang Anda masukkan.',
    formatTargetKey: (id, zone) => (zone.trim() ? `${id.trim()}(${zone.trim()})` : id.trim()),
  };
}

export function validateGameAccountId(
  game: Pick<CatalogGame, 'id' | 'name' | 'zoneRequired' | 'zoneLabel'>,
  rawPlayerId: string,
  rawServerZone: string
): {
  valid: boolean;
  playerId: string;
  serverZone: string;
  targetAccountKey: string;
  errors: { playerId?: string; serverZone?: string };
} {
  const rule = getGameAccountRule(game);
  const playerId = rawPlayerId.trim();
  const serverZone = rawServerZone.trim();
  const errors: { playerId?: string; serverZone?: string } = {};

  if (!rule.idPattern.test(playerId)) {
    errors.playerId = rule.idErrorMessage;
  }

  if (rule.zoneMode === 'select') {
    const allowed = rule.zoneOptions || [];
    if (!serverZone || (allowed.length > 0 && !allowed.includes(serverZone))) {
      errors.serverZone = rule.zoneErrorMessage || `Pilih ${rule.zoneLabel || 'Server'}.`;
    }
  } else if (rule.zoneMode === 'numeric' || game.zoneRequired) {
    if (!serverZone || (rule.zonePattern && !rule.zonePattern.test(serverZone))) {
      errors.serverZone = rule.zoneErrorMessage || `Masukkan ${rule.zoneLabel || 'Zone ID'} yang valid.`;
    }
  }

  return {
    valid: Object.keys(errors).length === 0,
    playerId,
    serverZone,
    targetAccountKey: rule.formatTargetKey(playerId, serverZone),
    errors,
  };
}
