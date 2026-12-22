export interface ResponsiveImageAttrs {
  src: string;
  srcSet?: string;
  sizes?: string;
}

const LOCAL_WEBP_PATTERN = /^(\/images\/[a-z0-9-]+)-(?:800|1600)\.webp$/;

export function getResponsiveImageAttrs(
  src: string,
  displayWidth: number,
  customSizes?: string,
): ResponsiveImageAttrs {
  const match = LOCAL_WEBP_PATTERN.exec(src);
  if (!match) {
    return { src };
  }

  const base = match[1];
  const smallUrl = `${base}-800.webp`;
  const largeUrl = `${base}-1600.webp`;
  const defaultSizes =
    displayWidth >= 1000
      ? '100vw'
      : '(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 400px';

  return {
    src: displayWidth <= 800 ? smallUrl : largeUrl,
    srcSet: `${smallUrl} 800w, ${largeUrl} 1600w`,
    sizes: customSizes ?? defaultSizes,
  };
}
