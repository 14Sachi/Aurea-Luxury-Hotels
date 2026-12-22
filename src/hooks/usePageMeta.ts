import { useEffect } from 'react';

export interface PageMetaOptions {
  image?: string;
  canonicalPath?: string;
  type?: 'website' | 'article';
  jsonLd?: Record<string, unknown> | null;
}

const JSON_LD_ATTR = 'data-aurea-page-jsonld';

function setMetaTag(attr: 'name' | 'property', key: string, value: string): void {
  let el = document.querySelector(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', value);
}

function setCanonicalLink(href: string): void {
  let link = document.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
  if (!link) {
    link = document.createElement('link');
    link.setAttribute('rel', 'canonical');
    document.head.appendChild(link);
  }
  link.setAttribute('href', href);
}

function toAbsoluteUrl(value: string): string {
  if (/^https?:\/\//i.test(value)) return value;
  const origin = window.location.origin;
  return `${origin}${value.startsWith('/') ? value : `/${value}`}`;
}

export function usePageMeta(
  title: string,
  description: string,
  options?: PageMetaOptions,
): void {
  const image = options?.image;
  const canonicalPath = options?.canonicalPath;
  const type = options?.type ?? 'website';
  const jsonLdString = options?.jsonLd ? JSON.stringify(options.jsonLd) : null;

  useEffect(() => {
    const fullTitle = title.includes('AUREA') ? title : `${title} — AUREA`;
    document.title = fullTitle;

    const canonicalUrl = canonicalPath
      ? toAbsoluteUrl(canonicalPath)
      : `${window.location.origin}${window.location.pathname}`;
    const absoluteImage = toAbsoluteUrl(image ?? '/images/lake-como-1600.webp');

    setCanonicalLink(canonicalUrl);
    setMetaTag('name', 'description', description);
    setMetaTag('property', 'og:type', type);
    setMetaTag('property', 'og:site_name', 'AUREA');
    setMetaTag('property', 'og:title', fullTitle);
    setMetaTag('property', 'og:description', description);
    setMetaTag('property', 'og:url', canonicalUrl);
    setMetaTag('property', 'og:image', absoluteImage);
    setMetaTag('name', 'twitter:card', 'summary_large_image');
    setMetaTag('name', 'twitter:title', fullTitle);
    setMetaTag('name', 'twitter:description', description);
    setMetaTag('name', 'twitter:image', absoluteImage);

    let script = document.querySelector(`script[${JSON_LD_ATTR}="true"]`) as HTMLScriptElement | null;
    if (jsonLdString) {
      if (!script) {
        script = document.createElement('script');
        script.type = 'application/ld+json';
        script.setAttribute(JSON_LD_ATTR, 'true');
        document.head.appendChild(script);
      }
      script.textContent = jsonLdString;
    } else if (script) {
      script.remove();
    }

    return () => {
      const existing = document.querySelector(`script[${JSON_LD_ATTR}="true"]`);
      if (existing && jsonLdString) {
        existing.remove();
      }
    };
  }, [title, description, image, canonicalPath, type, jsonLdString]);
}
