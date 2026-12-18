import { useState } from 'react';
import { UtensilsCrossed } from 'lucide-react';

interface FoodImageProps {
  src?: string;
  alt: string;
  className?: string;
}

export function FoodImage({ src, alt, className = '' }: FoodImageProps) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#e5ede0] via-[#edf2e6] to-[#fbf3d5] text-[#2e5e3e] ${className}`}
        role="img"
        aria-label={alt}
      >
        <UtensilsCrossed className="h-7 w-7 opacity-60" strokeWidth={1.6} />
        <span className="mt-2 px-3 text-center text-xs font-medium text-[#56526d] line-clamp-1">
          {alt}
        </span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`object-cover ${className}`}
    />
  );
}
