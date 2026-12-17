import { useState } from 'react';
import { Gamepad2, Shield, Crosshair, Crown, Trophy, Swords } from 'lucide-react';
import type { CatalogGame, GameCategory } from '../types/store';

interface GameArtworkProps {
  game: CatalogGame;
  className?: string;
}

function CategoryArtMotif({
  category,
  accentColor,
}: {
  category: GameCategory;
  accentColor: string;
}) {
  if (category === 'MOBA') {
    return (
      <svg
        viewBox="0 0 320 240"
        className="absolute inset-0 w-full h-full pointer-events-none"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="moba-line" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={accentColor} stopOpacity="0.45" />
            <stop offset="100%" stopColor="#f59e0b" stopOpacity="0.25" />
          </linearGradient>
        </defs>
        <polygon
          points="160,26 244,74 244,166 160,214 76,166 76,74"
          fill="none"
          stroke="url(#moba-line)"
          strokeWidth="1.5"
        />
        <polygon
          points="160,48 224,84 224,156 160,192 96,156 96,84"
          fill="none"
          stroke="#ffffff"
          strokeOpacity="0.1"
          strokeWidth="1"
        />
        <path
          d="M40 205 L145 95 M175 145 L280 35"
          stroke={accentColor}
          strokeOpacity="0.28"
          strokeWidth="1.25"
        />
      </svg>
    );
  }

  if (category === 'FPS') {
    return (
      <svg
        viewBox="0 0 320 240"
        className="absolute inset-0 w-full h-full pointer-events-none"
        aria-hidden="true"
      >
        <circle
          cx="160"
          cy="120"
          r="78"
          fill="none"
          stroke={accentColor}
          strokeOpacity="0.32"
          strokeWidth="1.25"
          strokeDasharray="6 6"
        />
        <circle
          cx="160"
          cy="120"
          r="52"
          fill="none"
          stroke="#ffffff"
          strokeOpacity="0.14"
          strokeWidth="1"
        />
        <path
          d="M160 20 V60 M160 180 V220 M42 120 H94 M226 120 H278"
          stroke={accentColor}
          strokeOpacity="0.4"
          strokeWidth="1.5"
        />
        <path
          d="M46 46 L68 46 L68 68 M274 46 L252 46 L252 68 M46 194 L68 194 L68 172 M274 194 L252 194 L252 172"
          fill="none"
          stroke="#ffffff"
          strokeOpacity="0.16"
          strokeWidth="1.25"
        />
      </svg>
    );
  }

  if (category === 'Sports') {
    return (
      <svg
        viewBox="0 0 320 240"
        className="absolute inset-0 w-full h-full pointer-events-none"
        aria-hidden="true"
      >
        <rect
          x="30"
          y="26"
          width="260"
          height="188"
          rx="14"
          fill="none"
          stroke="#ffffff"
          strokeOpacity="0.12"
          strokeWidth="1.2"
        />
        <line
          x1="160"
          y1="26"
          x2="160"
          y2="214"
          stroke="#ffffff"
          strokeOpacity="0.12"
          strokeWidth="1.2"
        />
        <circle
          cx="160"
          cy="120"
          r="46"
          fill="none"
          stroke={accentColor}
          strokeOpacity="0.35"
          strokeWidth="1.5"
        />
        <path
          d="M20 205 L110 155 M210 85 L300 35"
          stroke="#f59e0b"
          strokeOpacity="0.25"
          strokeWidth="1.25"
        />
      </svg>
    );
  }

  if (category === 'RPG') {
    return (
      <svg
        viewBox="0 0 320 240"
        className="absolute inset-0 w-full h-full pointer-events-none"
        aria-hidden="true"
      >
        <polygon
          points="160,24 202,120 160,216 118,120"
          fill="none"
          stroke={accentColor}
          strokeOpacity="0.35"
          strokeWidth="1.4"
        />
        <polygon
          points="72,120 160,82 248,120 160,158"
          fill="none"
          stroke="#ffffff"
          strokeOpacity="0.14"
          strokeWidth="1.1"
        />
        <circle cx="80" cy="54" r="2.2" fill="#f59e0b" fillOpacity="0.5" />
        <circle cx="244" cy="64" r="2.2" fill="#38bdf8" fillOpacity="0.55" />
        <circle cx="232" cy="186" r="2.2" fill="#f59e0b" fillOpacity="0.45" />
      </svg>
    );
  }

  if (category === 'Voucher') {
    return (
      <svg
        viewBox="0 0 320 240"
        className="absolute inset-0 w-full h-full pointer-events-none"
        aria-hidden="true"
      >
        <rect
          x="44"
          y="46"
          width="232"
          height="148"
          rx="16"
          fill="none"
          stroke={accentColor}
          strokeOpacity="0.34"
          strokeWidth="1.5"
        />
        <line
          x1="96"
          y1="46"
          x2="96"
          y2="194"
          stroke="#ffffff"
          strokeOpacity="0.15"
          strokeWidth="1.2"
          strokeDasharray="5 5"
        />
        <path
          d="M174 36 L146 126 L172 126 L148 204"
          fill="none"
          stroke="#f59e0b"
          strokeOpacity="0.28"
          strokeWidth="2"
        />
      </svg>
    );
  }

  // Battle Royale default geometric contour motif
  return (
    <svg
      viewBox="0 0 320 240"
      className="absolute inset-0 w-full h-full pointer-events-none"
      aria-hidden="true"
    >
      <path
        d="M160 28 L242 66 L228 158 L160 210 L92 158 L78 66 Z"
        fill="none"
        stroke={accentColor}
        strokeOpacity="0.34"
        strokeWidth="1.5"
      />
      <path
        d="M35 190 L132 94 M188 146 L285 48"
        stroke="#f59e0b"
        strokeOpacity="0.24"
        strokeWidth="1.5"
      />
      <circle
        cx="160"
        cy="120"
        r="58"
        fill="none"
        stroke="#ffffff"
        strokeOpacity="0.11"
        strokeWidth="1"
      />
    </svg>
  );
}

const PORTRAIT_COVER_GAMES = new Set([
  'pubg-mobile',
  'honkai-star-rail',
  'zenless-zone-zero',
  'arena-breakout',
  'lol-wild-rift',
  'cod-mobile',
]);

const LIGHT_LOGO_GAMES = new Set(['valorant']);

export function GameArtwork({ game, className = 'w-full aspect-[4/3]' }: GameArtworkProps) {
  const [imgFailed, setImgFailed] = useState(false);

  if (game.imageUrl && !imgFailed) {
    if (LIGHT_LOGO_GAMES.has(game.id)) {
      return (
        <div className={`relative overflow-hidden bg-white p-5 flex items-center justify-center ${className}`}>
          <img
            src={game.imageUrl}
            alt={`${game.name} — ${game.publisher}`}
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-contain transition-transform duration-300 group-hover:scale-[1.04]"
          />
        </div>
      );
    }

    if (PORTRAIT_COVER_GAMES.has(game.id)) {
      return (
        <div className={`relative overflow-hidden bg-[#0B1120] ${className}`}>
          <img
            src={game.imageUrl}
            alt=""
            aria-hidden="true"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover scale-110 blur-md opacity-45"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-[#0B1120]/35"
          />
          <img
            src={game.imageUrl}
            alt={`${game.name} — ${game.publisher}`}
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="relative z-10 w-full h-full object-contain transition-transform duration-300 group-hover:scale-[1.03]"
          />
        </div>
      );
    }

    return (
      <div className={`relative overflow-hidden bg-[#0B1120] ${className}`}>
        <img
          src={game.imageUrl}
          alt={`${game.name} — ${game.publisher}`}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover object-top transition-transform duration-300 group-hover:scale-[1.03]"
        />
        <div
          aria-hidden="true"
          className="absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-[#0B1120]/50 to-transparent pointer-events-none"
        />
      </div>
    );
  }

  const Icon =
    game.category === 'MOBA'
      ? Crown
      : game.category === 'FPS'
        ? Crosshair
        : game.category === 'Sports'
          ? Trophy
          : game.category === 'RPG'
            ? Swords
            : game.category === 'Voucher'
              ? Gamepad2
              : Shield;

  const monogram = game.name
    .split(/[\s:]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('');

  const spotlightX = 24 + ((game.sortOrder * 19) % 56);
  const spotlightY = 18 + ((game.sortOrder * 13) % 30);

  return (
    <div
      className={`relative overflow-hidden flex items-center justify-center p-6 text-white bg-[#0B1120] ${className}`}
      style={{
        background: `radial-gradient(circle at ${spotlightX}% ${spotlightY}%, ${game.accentColor}70 0%, #0B1120 74%)`,
      }}
    >
      <CategoryArtMotif category={game.category} accentColor={game.accentColor} />

      <div className="relative z-10 flex items-center gap-3 px-4 py-3 rounded-2xl border border-white/20 bg-[#0B1120]/75 backdrop-blur-sm shadow-lg">
        <Icon className="w-6 h-6 text-white shrink-0" aria-hidden="true" />
        <span className="font-display text-base font-bold tracking-wider text-white">
          {monogram}
        </span>
      </div>

      <span
        aria-hidden="true"
        className="absolute top-3 left-3.5 text-[11px] font-medium tracking-wide text-slate-300/85"
      >
        {game.category}
      </span>
    </div>
  );
}
