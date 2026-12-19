import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import ShowMap from "./ShowMap";

const src = "https://www.google.com/maps?q=6.4269%2C3.4227&z=15&output=embed";
const directions = "https://www.google.com/maps/dir/?api=1&destination=6.4269%2C3.4227";
const props = { title: "Map of Eko Hotel", showLabel: "Show map", note: "The map comes from Google Maps.", openLabel: "Open in Google Maps" };

describe("ShowMap (click-to-load)", () => {
  it("loads nothing from Google before the visitor asks: no iframe, a Show map button and the note", () => {
    const out = renderToStaticMarkup(<ShowMap src={src} directions={directions} {...props} />);
    expect(out).not.toContain("<iframe");
    expect(out).not.toContain("output=embed");
    expect(out).toContain("Show map");
    expect(out).toContain("The map comes from Google Maps.");
    // "Open in Google Maps" stays an ordinary link, which loads nothing until followed.
    expect(out).toContain(`href="${directions.replace(/&/g, "&amp;")}"`);
  });

  it("shows only the directions link when there is no map", () => {
    const out = renderToStaticMarkup(<ShowMap src={null} directions={directions} {...props} />);
    expect(out).not.toContain("Show map");
    expect(out).not.toContain("The map comes from Google Maps.");
    expect(out).toContain("Open in Google Maps");
  });
});
