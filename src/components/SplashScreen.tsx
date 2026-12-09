import React, { useEffect, useState } from 'react';

interface SplashScreenProps {
  onDone: () => void;
}

export const SplashScreen: React.FC<SplashScreenProps> = ({ onDone }) => {
  const [fading, setFading] = useState(false);

  useEffect(() => {
    const fadeTimer = window.setTimeout(() => setFading(true), 1250);
    const doneTimer = window.setTimeout(() => onDone(), 1750);
    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(doneTimer);
    };
  }, [onDone]);

  return (
    <div
      className={`rosera-splash ${fading ? 'is-fading' : ''}`}
      onClick={() => {
        setFading(true);
        window.setTimeout(onDone, 320);
      }}
    >
      <img src="./splash.jpg" alt="Rosera" className="rosera-splash-img" draggable={false} />
    </div>
  );
};
