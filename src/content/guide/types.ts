/** A page of the Field Guide. (The texts use the markup of rich.ts.) */
export interface GuideEntry {
  /** Its name in addresses and links: `#/guide/led`, `[LED](led)`. */
  id: string;
  title: string;
  /** One sentence for lists. */
  summary: string;
}
