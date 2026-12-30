import type { ActionSettings, DialSurface } from "@vibetribe/deck";

/** Surface without hardware: remembers the last image per key and strip and the last settings per dial (headless mode, tests). */
export class MemorySurface implements DialSurface {
  readonly images = new Map<string, string>();
  readonly strips = new Map<string, string>();
  readonly settings = new Map<string, ActionSettings>();
  readonly urls: string[] = [];
  readonly alerts: string[] = [];
  readonly switches: { keyId: string; device: string; profile: string | undefined }[] = [];

  setImage(keyId: string, image: string): boolean {
    this.images.set(keyId, image);
    return true;
  }

  setStrip(dialId: string, image: string): boolean {
    this.strips.set(dialId, image);
    return true;
  }

  setSettings(dialId: string, settings: ActionSettings): void {
    this.settings.set(dialId, settings);
  }

  openUrl(url: string): void {
    this.urls.push(url);
  }

  showAlert(keyId: string): void {
    this.alerts.push(keyId);
  }

  switchProfile(keyId: string, device: string, profile?: string): void {
    this.switches.push({ keyId, device, profile });
  }
}
