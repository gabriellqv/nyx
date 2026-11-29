import React, { useId } from 'react';

interface NyxLogoProps extends React.SVGProps<SVGSVGElement> {
  height?: number;
  variant?: 'wordmark' | 'mark';
  className?: string;
  enableGlitch?: boolean;
}

/**
 * Modern geometric vector logo for Nyx Core Banking & Ledger.
 * Features an engineered 'X' with parallel isometric clearance and rich brand-purple underpass.
 * Includes a full-character Watch Dogs / DedSec hybrid glitch effect (Options 1 + 5)
 * that cleanly slices and displaces all letters across their entire height exclusively on hover.
 */
export function NyxLogo({
  height = 24,
  variant = 'wordmark',
  className = '',
  enableGlitch = true,
  ...props
}: NyxLogoProps): React.JSX.Element {
  const rawId = useId();
  const cleanId = rawId.replace(/[:/]/g, '');
  const gradId = `nyx-grad-${cleanId}`;
  const deepGradId = `nyx-deep-${cleanId}`;
  const filterId = `nyx-glitch-filter-${cleanId}`;
  const baseContentId = `nyx-base-${cleanId}`;

  // 4 horizontal slice clips covering 100% of letter height (y = 0 to 24)
  const clip1Id = `nyx-clip-s1-${cleanId}`;
  const clip2Id = `nyx-clip-s2-${cleanId}`;
  const clip3Id = `nyx-clip-s3-${cleanId}`;
  const clip4Id = `nyx-clip-s4-${cleanId}`;

  if (variant === 'mark') {
    // Compact Monogram 'N' (aspect ratio 1:1, viewBox 0 0 24 24)
    return (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        height={height}
        width={height}
        className={`shrink-0 cursor-pointer group ${className}`}
        aria-label="Nyx mark"
        role="img"
        {...props}
      >
        <defs>
          <filter id={filterId} x="-20%" y="-20%" width="140%" height="140%">
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.08 0.85"
              numOctaves="1"
              result="noise"
            />
            <feDisplacementMap
              in="SourceGraphic"
              in2="noise"
              scale="3"
              xChannelSelector="R"
              yChannelSelector="G"
            />
          </filter>
          <clipPath id={`${cleanId}-m-top`}>
            <rect x="0" y="0" width="24" height="12" />
          </clipPath>
          <clipPath id={`${cleanId}-m-bot`}>
            <rect x="0" y="12" width="24" height="12" />
          </clipPath>
          <style>{`
            .nyx-mark-slice { display: none; }
            svg:hover .nyx-mark-static,
            .group:hover .nyx-mark-static { display: none; }
            svg:hover .nyx-mark-slice,
            .group:hover .nyx-mark-slice { display: block; }
            svg:hover .nyx-mark-s1,
            .group:hover .nyx-mark-s1 {
              animation: markTwitchTop 1.1s infinite steps(1);
            }
            svg:hover .nyx-mark-s2,
            .group:hover .nyx-mark-s2 {
              animation: markTwitchBot 1.1s infinite steps(1);
            }
            @keyframes markTwitchTop {
              0%, 100% { transform: translate(0, 0); filter: none; }
              20% { transform: translate(-2px, 0); filter: drop-shadow(1.5px 0 0 #b8a5e8); }
              40% { transform: translate(1.5px, 0); filter: none; }
              60% { transform: translate(-3px, 0); filter: url(#${filterId}) drop-shadow(-1.5px 0 0 #7963b5); }
              80% { transform: translate(1px, 0); }
            }
            @keyframes markTwitchBot {
              0%, 100% { transform: translate(0, 0); filter: none; }
              20% { transform: translate(2.5px, 0); filter: drop-shadow(-1.5px 0 0 #7963b5); }
              40% { transform: translate(-2px, 0); filter: none; }
              60% { transform: translate(3px, 0); filter: url(#${filterId}) drop-shadow(1.5px 0 0 #b8a5e8); }
              80% { transform: translate(-1px, 0); }
            }
          `}</style>
        </defs>
        {/* Normal static */}
        <g className="nyx-mark-static">
          <path
            d="M 1 1 h 5.5 l 11 15.5 V 1 h 5.5 v 22 h -5.5 L 6.5 7.5 V 23 H 1 Z"
            fill="#E5E0F0"
          />
          <polygon points="17.5,16.5 23,23 17.5,23" fill="#B8A5E8" />
        </g>
        {/* Hover Glitch */}
        <g className="nyx-mark-slice">
          <g className="nyx-mark-s1" clipPath={`url(#${cleanId}-m-top)`}>
            <path
              d="M 1 1 h 5.5 l 11 15.5 V 1 h 5.5 v 22 h -5.5 L 6.5 7.5 V 23 H 1 Z"
              fill="#E5E0F0"
            />
            <polygon points="17.5,16.5 23,23 17.5,23" fill="#B8A5E8" />
          </g>
          <g className="nyx-mark-s2" clipPath={`url(#${cleanId}-m-bot)`}>
            <path
              d="M 1 1 h 5.5 l 11 15.5 V 1 h 5.5 v 22 h -5.5 L 6.5 7.5 V 23 H 1 Z"
              fill="#E5E0F0"
            />
            <polygon points="17.5,16.5 23,23 17.5,23" fill="#B8A5E8" />
          </g>
        </g>
      </svg>
    );
  }

  // Full Wordmark 'NYX' (viewBox 0 0 80 24)
  const width = Math.round((height * 80) / 24);

  return (
    <svg
      viewBox="0 0 80 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      height={height}
      width={width}
      className={`shrink-0 select-none cursor-pointer group overflow-visible ${className}`}
      aria-label="Nyx logo"
      role="img"
      {...props}
    >
      <defs>
        {/* Brand highlight gradient for upper/lower X arms */}
        <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#D6C8F8" />
          <stop offset="100%" stopColor="#B8A5E8" />
        </linearGradient>

        {/* Brand deep purple gradient for X underpass connector */}
        <linearGradient id={deepGradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#7963B5" />
          <stop offset="100%" stopColor="#5E4B94" />
        </linearGradient>

        {/* SVG Displacement map for Option 5 micro-turbulence */}
        <filter id={filterId} x="-20%" y="-20%" width="140%" height="140%">
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.08 0.85"
            numOctaves="1"
            result="noise"
          />
          <feDisplacementMap
            in="SourceGraphic"
            in2="noise"
            scale="3.8"
            xChannelSelector="R"
            yChannelSelector="G"
          />
        </filter>

        {/* 4 horizontal slice clips dividing the entire character height (0-24px) */}
        <clipPath id={clip1Id}>
          <rect x="-15" y="0" width="110" height="6.5" />
        </clipPath>
        <clipPath id={clip2Id}>
          <rect x="-15" y="6.5" width="110" height="6" />
        </clipPath>
        <clipPath id={clip3Id}>
          <rect x="-15" y="12.5" width="110" height="6" />
        </clipPath>
        <clipPath id={clip4Id}>
          <rect x="-15" y="18.5" width="110" height="5.5" />
        </clipPath>

        {/* Canonical vector geometry for 'N', 'Y' and polished 'X' */}
        <g id={baseContentId}>
          {/* Letter 'N' */}
          <path
            d="M 0 0 h 5.5 l 11 15.5 V 0 h 5.5 v 24 h -5.5 L 5.5 8.5 V 24 H 0 Z"
            fill="#E5E0F0"
          />

          {/* Letter 'Y' */}
          <path
            d="M 28 0 h 5.8 L 39 9.8 L 44.2 0 H 50 L 41.6 13 V 24 h -5.2 V 13 L 28 0 Z"
            fill="#E5E0F0"
          />

          {/* Letter 'X' - Underpass Connector in Brand Purple (in place of black!) */}
          <polygon points="68.3,7.2 73.2,7.2 65.7,16.8 60.8,16.8" fill={`url(#${deepGradId})`} />

          {/* Letter 'X' - Main descent stroke (White) */}
          <polygon points="56,0 61.8,0 78,24 72.2,24" fill="#E5E0F0" />

          {/* Letter 'X' - Upper arm with 45° parallel cut */}
          <polygon points="72.2,0 78,0 73.2,7.2 68.3,7.2" fill={`url(#${gradId})`} />

          {/* Letter 'X' - Lower arm with 45° parallel cut */}
          <polygon points="65.7,16.8 60.8,16.8 56,24 61.8,24" fill={`url(#${gradId})`} />
        </g>

        {enableGlitch && (
          <style>{`
            /* Slices are hidden in normal state: zero overhead, pristine typography */
            .nyx-slice-layer {
              display: none;
            }

            /* On hover: hide static pass and show horizontal slicing across ALL letters */
            svg:hover .nyx-static-layer,
            .group:hover .nyx-static-layer {
              display: none;
            }
            svg:hover .nyx-slice-layer,
            .group:hover .nyx-slice-layer {
              display: block;
            }

            /* Stepped Watch Dogs keyframes across the 4 slices */
            svg:hover .nyx-s1,
            .group:hover .nyx-s1 {
              animation: nyxS1Anim 1.1s infinite steps(1);
            }
            svg:hover .nyx-s2,
            .group:hover .nyx-s2 {
              animation: nyxS2Anim 1.1s infinite steps(1);
            }
            svg:hover .nyx-s3,
            .group:hover .nyx-s3 {
              animation: nyxS3Anim 1.1s infinite steps(1);
            }
            svg:hover .nyx-s4,
            .group:hover .nyx-s4 {
              animation: nyxS4Anim 1.1s infinite steps(1);
            }

            /* Slice 1 (Top: 0 to 6.5px) */
            @keyframes nyxS1Anim {
              0%, 100% { transform: translate(0, 0); filter: none; }
              16% { transform: translate(-1.5px, 0); filter: drop-shadow(1px 0 0 #b8a5e8); }
              32% { transform: translate(2px, 0); filter: none; }
              48% { transform: translate(-2.5px, 0); filter: url(#${filterId}); }
              64% { transform: translate(1px, 0); filter: none; }
              80% { transform: translate(0, 0); }
            }

            /* Slice 2 (Upper-mid: 6.5 to 12.5px) - Heavy offset left */
            @keyframes nyxS2Anim {
              0%, 100% { transform: translate(0, 0); filter: none; }
              16% { transform: translate(-4.5px, 0); filter: drop-shadow(2px 0 0 #b8a5e8); }
              32% { transform: translate(3px, 0); filter: none; }
              48% { transform: translate(-5px, 0); filter: url(#${filterId}) drop-shadow(-2px 0 0 #7963b5); }
              64% { transform: translate(4px, 0); filter: none; }
              80% { transform: translate(-2px, 0); }
            }

            /* Slice 3 (Lower-mid: 12.5 to 18.5px) - Heavy offset right */
            @keyframes nyxS3Anim {
              0%, 100% { transform: translate(0, 0); filter: none; }
              16% { transform: translate(4px, 0); filter: drop-shadow(-2px 0 0 #7963b5); }
              32% { transform: translate(-3.5px, 0); filter: none; }
              48% { transform: translate(5.5px, 0); filter: url(#${filterId}) drop-shadow(2px 0 0 #b8a5e8); }
              64% { transform: translate(-4px, 0); filter: none; }
              80% { transform: translate(2px, 0); }
            }

            /* Slice 4 (Base: 18.5 to 24px) */
            @keyframes nyxS4Anim {
              0%, 100% { transform: translate(0, 0); filter: none; }
              16% { transform: translate(-2px, 0); filter: none; }
              32% { transform: translate(1.5px, 0); filter: drop-shadow(1px 0 0 #7963b5); }
              48% { transform: translate(-3px, 0); filter: url(#${filterId}); }
              64% { transform: translate(2px, 0); filter: none; }
              80% { transform: translate(0, 0); }
            }
          `}</style>
        )}
      </defs>

      {/* Pristine Normal State (100% aligned, clean, zero glitch when not hovered) */}
      <g className="nyx-static-layer">
        <use href={`#${baseContentId}`} />
      </g>

      {/* Glitch Slices: Active EXCLUSIVELY on hover across the entire height of all letters */}
      {enableGlitch && (
        <g className="nyx-slice-layer">
          {/* Slice 1 (y: 0 - 6.5px) */}
          <g className="nyx-s1" clipPath={`url(#${clip1Id})`}>
            <use href={`#${baseContentId}`} />
          </g>

          {/* Slice 2 (y: 6.5 - 12.5px) */}
          <g className="nyx-s2" clipPath={`url(#${clip2Id})`}>
            <use href={`#${baseContentId}`} />
          </g>

          {/* Slice 3 (y: 12.5 - 18.5px) */}
          <g className="nyx-s3" clipPath={`url(#${clip3Id})`}>
            <use href={`#${baseContentId}`} />
          </g>

          {/* Slice 4 (y: 18.5 - 24px) */}
          <g className="nyx-s4" clipPath={`url(#${clip4Id})`}>
            <use href={`#${baseContentId}`} />
          </g>
        </g>
      )}
    </svg>
  );
}
