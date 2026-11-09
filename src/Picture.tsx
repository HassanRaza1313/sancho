import { useState } from "react";
import type { Photo } from "../shared/types.ts";

const WIDTHS = [400, 700, 1000, 1400, 2000];

const sized = (url: string, width: number) =>
  `${url}${url.includes("?") ? "&" : "?"}w=${width}&fit=crop&auto=format&q=70`;

/**
 * A photo, or `fallback` if there's none or it fails to load.
 * `sizes` is how wide it displays, so phones never download a laptop-sized image.
 */
export function Picture(props: {
  photo?: Photo;
  src?: string;
  alt?: string;
  sizes: string;
  eager?: boolean;
  fallback?: React.ReactNode;
}) {
  const [failed, setFailed] = useState(false);
  const url = props.photo?.url;
  if ((!url && !props.src) || failed) return <>{props.fallback ?? null}</>;
  return (
    <img
      className="picture"
      src={props.src ?? sized(url!, 1000)}
      srcSet={url ? WIDTHS.map((w) => `${sized(url, w)} ${w}w`).join(", ") : undefined}
      sizes={url ? props.sizes : undefined}
      alt={props.alt ?? props.photo?.alt ?? ""}
      loading={props.eager ? "eager" : "lazy"}
      fetchPriority={props.eager ? "high" : undefined}
      decoding="async"
      onError={() => setFailed(true)}
    />
  );
}

export function Credit({ photo }: { photo?: Photo }) {
  if (!photo) return null;
  return (
    <span className="credit">
      Photo: <a href={photo.creditUrl} target="_blank" rel="noreferrer">{photo.credit}</a> on {photo.source}
    </span>
  );
}
