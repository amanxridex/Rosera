import React from 'react';

interface RoseraLogoProps {
  size?: number;
  className?: string;
}

export const RoseraLogo: React.FC<RoseraLogoProps> = ({ size = 22, className = '' }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 64 64"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-label="Rosera logo"
  >
    <path
      d="M27.5 29.5
         C21 24.5, 22 14, 29.5 11.5
         C33.5 10.2, 37.5 12.2, 39.2 15.2
         C41.8 11.8, 46.8 11.2, 50.8 14.5
         C55.5 18.4, 55.2 26.2, 49.5 30.2
         C46.5 32.3, 42.5 33.2, 38.5 33.8
         C42.2 38.5, 41.2 49.5, 33.5 52.2
         C29.5 53.6, 25.5 51.6, 23.8 48.6
         C21.2 52, 16.2 52.6, 12.2 49.3
         C7.5 45.4, 7.8 37.6, 13.5 33.6
         C16.5 31.5, 21.5 30.4, 27.5 29.5 Z"
      stroke="currentColor"
      strokeWidth="5.4"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);
