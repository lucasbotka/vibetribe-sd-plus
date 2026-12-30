import { errorName } from "@vibetribe/infra";
import type { ActionSettings, DialSurface } from "./surface";

/** The slice of the Stream Deck SDK the surface uses; the real `streamDeck` satisfies it. */
export interface SdkLike {
  actions: {
    getActionById(id: string): SdkAction | undefined;
  };
  system: { openUrl(url: string): Promise<void> };
  profiles: { switchToProfile(deviceId: string, profile?: string): Promise<void> };
}

export interface SdkAction {
  isKey(): this is SdkKey;
  isDial(): this is SdkDial;
}

export interface SdkKey {
  setImage(image: string): Promise<void>;
  showAlert(): Promise<void>;
}

/** A dial (Stream Deck +): its touch strip segment shows the layout's `canvas` pixmap. */
export interface SdkDial {
  setFeedback(payload: { canvas: string }): Promise<void>;
  setSettings(settings: ActionSettings): Promise<void>;
}

/** The only place that talks to the Stream Deck app: images, settings, URLs, profiles. Never throws. */
export function createSdkSurface(sd: SdkLike, log: (line: string) => void): DialSurface {
  const showAlert = (keyId: string): void => {
    try {
      const action = sd.actions.getActionById(keyId);
      if (!action?.isKey()) {
        log(`showAlert ${keyId} dropped: action not visible`);
        return;
      }
      action.showAlert().catch((err) => log(`showAlert ${keyId} rejected: ${errorName(err)}`));
    } catch (err) {
      log(`showAlert ${keyId} failed: ${errorName(err)}`);
    }
  };
  return {
    setImage(keyId, image) {
      try {
        const action = sd.actions.getActionById(keyId);
        if (!action?.isKey()) {
          log(`setImage ${keyId} dropped: action not visible`);
          return false;
        }
        action.setImage(image).catch((err) => log(`setImage ${keyId} rejected: ${errorName(err)}`));
        return true;
      } catch (err) {
        log(`setImage ${keyId} failed: ${errorName(err)}`);
        return false;
      }
    },
    setStrip(dialId, image) {
      try {
        const action = sd.actions.getActionById(dialId);
        if (!action?.isDial()) {
          log(`setStrip ${dialId} dropped: dial not visible`);
          return false;
        }
        action
          .setFeedback({ canvas: image })
          .catch((err) => log(`setStrip ${dialId} rejected: ${errorName(err)}`));
        return true;
      } catch (err) {
        log(`setStrip ${dialId} failed: ${errorName(err)}`);
        return false;
      }
    },
    setSettings(dialId, settings) {
      try {
        const action = sd.actions.getActionById(dialId);
        if (!action?.isDial()) {
          log(`setSettings ${dialId} dropped: dial not visible`);
          return;
        }
        action
          .setSettings(settings)
          .catch((err) => log(`setSettings ${dialId} rejected: ${errorName(err)}`));
      } catch (err) {
        log(`setSettings ${dialId} failed: ${errorName(err)}`);
      }
    },
    openUrl(url) {
      try {
        sd.system.openUrl(url).catch((err) => log(`openUrl rejected: ${errorName(err)}`));
      } catch (err) {
        log(`openUrl failed: ${errorName(err)}`);
      }
    },
    showAlert,
    switchProfile(keyId, device, profile) {
      const name = profile ?? "previous";
      try {
        sd.profiles.switchToProfile(device, profile).catch((err) => {
          log(`switchProfile ${name} rejected: ${errorName(err)}`);
          showAlert(keyId);
        });
      } catch (err) {
        log(`switchProfile ${name} failed: ${errorName(err)}`);
        showAlert(keyId);
      }
    },
  };
}
