import React, { useEffect, useRef, useState } from 'react';
import { loadGifCharacter } from '../scene/gifCharacters.js';

export default function MemePreview({ character, className = '' }) {
  const ref = useRef(null);
  const [status, setStatus] = useState('loading');
  useEffect(() => {
    let active = true, timer;
    setStatus('loading');
    loadGifCharacter(character.id).then(asset => {
      if (!active) return;
      const target = ref.current;
      target.width = 180; target.height = 150;
      const context = target.getContext('2d', { willReadFrequently: true });
      const render = () => {
        asset.update();
        const scale = Math.min(170 / asset.width, 144 / asset.height);
        const width = asset.width * scale, height = asset.height * scale;
        context.clearRect(0, 0, target.width, target.height);
        context.drawImage(asset.display, (180 - width) / 2, 150 - height, width, height);
      };
      render();
      timer = setInterval(render, 80);
      setStatus('ready');
    }).catch(() => { if (active) setStatus('error'); });
    return () => { active = false; clearInterval(timer); };
  }, [character.id]);
  return <div className={`relative flex items-center justify-center ${className}`} data-meme-id={character.id} data-meme-status={status}>
    <canvas ref={ref} className="w-full h-full object-contain" aria-label={character.name} />
    {status !== 'ready' && <span className="absolute inset-0 flex items-center justify-center text-[10px] text-[#a7b59d]">
      {status === 'error' ? 'Không tải được GIF' : 'Đang tải…'}
    </span>}
  </div>;
}
