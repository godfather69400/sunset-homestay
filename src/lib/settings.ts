import { prisma } from "./prisma";
import {
  DEFAULT_ABOUT_PROPERTY,
  DEFAULT_HOUSE_POLICIES,
  DEFAULT_HOW_TO_REACH,
  DEFAULT_NEARBY_PLACES,
} from "./content";
import type { WebsiteOperatingMode } from "./operating-mode";

const SETTINGS_ID = "singleton";

export type SiteSettings = {
  websiteMode: WebsiteOperatingMode;
  depositPercent: number;
  freeCancellationDays: number;
  cancellationFeePercent: number;
  housePolicies: string[];
  aboutProperty: string;
  howToReach: string;
  nearbyPlaces: string[];
};

const DEFAULT_SETTINGS: SiteSettings = {
  websiteMode: "LIVE",
  depositPercent: 100,
  freeCancellationDays: 3,
  cancellationFeePercent: 25,
  housePolicies: [...DEFAULT_HOUSE_POLICIES],
  aboutProperty: DEFAULT_ABOUT_PROPERTY,
  howToReach: DEFAULT_HOW_TO_REACH,
  nearbyPlaces: [...DEFAULT_NEARBY_PLACES],
};

function withContentDefaults(setting: {
  websiteMode: WebsiteOperatingMode;
  depositPercent: number;
  freeCancellationDays: number;
  cancellationFeePercent: number;
  housePolicies: string[];
  aboutProperty: string;
  howToReach: string;
  nearbyPlaces: string[];
}): SiteSettings {
  return {
    websiteMode: setting.websiteMode,
    depositPercent: setting.depositPercent,
    freeCancellationDays: setting.freeCancellationDays,
    cancellationFeePercent: setting.cancellationFeePercent,
    housePolicies: setting.housePolicies.length ? setting.housePolicies : [...DEFAULT_HOUSE_POLICIES],
    aboutProperty: setting.aboutProperty.trim() || DEFAULT_ABOUT_PROPERTY,
    howToReach: setting.howToReach.trim() || DEFAULT_HOW_TO_REACH,
    nearbyPlaces: setting.nearbyPlaces.length ? setting.nearbyPlaces : [...DEFAULT_NEARBY_PLACES],
  };
}

export async function getSiteSettings(): Promise<SiteSettings> {
  try {
    const setting = await prisma.siteSetting.findUnique({ where: { id: SETTINGS_ID } });
    if (!setting) return DEFAULT_SETTINGS;
    return withContentDefaults(setting);
  } catch (error) {
    console.warn("Could not load site settings, using defaults", error);
    return DEFAULT_SETTINGS;
  }
}

export async function getDepositPercent(): Promise<number> {
  const settings = await getSiteSettings();
  return settings.depositPercent;
}

export async function setDepositPercent(percent: number): Promise<number> {
  const clamped = Math.min(100, Math.max(1, Math.round(percent)));
  const setting = await prisma.siteSetting.upsert({
    where: { id: SETTINGS_ID },
    update: { depositPercent: clamped },
    create: { id: SETTINGS_ID, depositPercent: clamped },
  });
  return setting.depositPercent;
}

export async function getCancellationPolicy() {
  const settings = await getSiteSettings();
  return {
    freeCancellationDays: settings.freeCancellationDays,
    cancellationFeePercent: settings.cancellationFeePercent,
  };
}

export async function setCancellationPolicy(input: {
  freeCancellationDays: number;
  cancellationFeePercent: number;
}) {
  const freeCancellationDays = Math.min(30, Math.max(0, Math.round(input.freeCancellationDays)));
  const cancellationFeePercent = Math.min(100, Math.max(0, Math.round(input.cancellationFeePercent)));
  const setting = await prisma.siteSetting.upsert({
    where: { id: SETTINGS_ID },
    update: { freeCancellationDays, cancellationFeePercent },
    create: { id: SETTINGS_ID, freeCancellationDays, cancellationFeePercent },
  });
  return {
    freeCancellationDays: setting.freeCancellationDays,
    cancellationFeePercent: setting.cancellationFeePercent,
  };
}

export async function setSiteContent(input: {
  housePolicies?: string[];
  aboutProperty?: string;
  howToReach?: string;
  nearbyPlaces?: string[];
}) {
  const current = await getSiteSettings();
  const housePolicies = (input.housePolicies ?? current.housePolicies)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 20);
  const nearbyPlaces = (input.nearbyPlaces ?? current.nearbyPlaces)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 20);
  const aboutProperty = (input.aboutProperty ?? current.aboutProperty).trim().slice(0, 2000);
  const howToReach = (input.howToReach ?? current.howToReach).trim().slice(0, 2000);

  const setting = await prisma.siteSetting.upsert({
    where: { id: SETTINGS_ID },
    update: { housePolicies, aboutProperty, howToReach, nearbyPlaces },
    create: { id: SETTINGS_ID, housePolicies, aboutProperty, howToReach, nearbyPlaces },
  });

  return withContentDefaults(setting);
}
