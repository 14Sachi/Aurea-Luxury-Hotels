import { useState } from 'react';
import { getResponsiveImageAttrs } from '../lib/images.ts';

interface SafeImageProps {
  src: string;
  alt: string;
  width: number;
  height: number;
  sizes?: string;
  className?: string;
  eager?: boolean;
}

export function SafeImage({
  src,
  alt,
  width,
  height,
  sizes,
  className = '',
  eager = false,
}: SafeImageProps) {
  const [failed, setFailed] = useState(false);

  if (failed || !src) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={`flex items-center justify-center bg-gradient-to-br from-[#EFECE6] to-[#E2DBD0] text-center p-6 ${className}`}
      >
        <span className="font-serif text-lg tracking-wide text-[#5C564D]">{alt}</span>
      </div>
    );
  }

  const responsive = getResponsiveImageAttrs(src, width, sizes);

  return (
    <img
      src={responsive.src}
      srcSet={responsive.srcSet}
      sizes={responsive.sizes}
      alt={alt}
      width={width}
      height={height}
      loading={eager ? 'eager' : 'lazy'}
      decoding={eager ? 'sync' : 'async'}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
