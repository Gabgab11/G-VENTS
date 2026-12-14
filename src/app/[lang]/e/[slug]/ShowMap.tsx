"use client";

import { useState } from "react";
import { ExternalLink, Map as MapIcon } from "lucide-react";
import { Button } from "@/design";

// The venue card's map and "Open in Google Maps". The Google embed is click-to-load: nothing is
// requested from Google until the visitor presses "Show map", so a page view sets no Google cookies
// (privacy policy, "Cookies and Local Storage"). "Open in Google Maps" is an ordinary link.
export default function ShowMap({
  src,
  title,
  showLabel,
  note,
  openLabel,
  directions,
}: {
  src: string | null;
  title: string;
  showLabel: string;
  note: string;
  openLabel: string;
  directions: string | null;
}) {
  const [shown, setShown] = useState(false);
  return (
    <>
      {src && shown && <iframe className="ev-map" src={src} title={title} loading="lazy" referrerPolicy="strict-origin-when-cross-origin" allowFullScreen />}
      {(directions || (src && !shown)) && (
        <div className="ev-venue-actions">
          {src && !shown && (
            <Button type="button" size="sm" variant="secondary" onClick={() => setShown(true)}>
              <MapIcon size={16} strokeWidth={1.75} aria-hidden />
              {showLabel}
            </Button>
          )}
          {directions && (
            <Button href={directions} target="_blank" rel="noopener noreferrer" size="sm" variant="secondary">
              <ExternalLink size={16} strokeWidth={1.75} aria-hidden />
              {openLabel}
            </Button>
          )}
        </div>
      )}
      {src && !shown && <p className="ev-map-note">{note}</p>}
    </>
  );
}
