import type { Platform } from "@/db/schema";

export type Step = { key: string; who: "seller" | "buyer"; text: string };

// The handover checklist shown in the deal room. Buyers tick their steps; the escrow
// releases only after the buyer confirms (or the inspection window runs out).
export const HANDOVER: Record<Platform, Step[]> = {
  instagram: [
    { key: "login", who: "seller", text: "Put the username, password and email login in the deal room's sealed box." },
    { key: "signin", who: "buyer", text: "Sign in and check the followers, posts and insights match the listing." },
    { key: "email", who: "buyer", text: "Change the account email to one only you control." },
    { key: "phone", who: "buyer", text: "Change or remove the phone number." },
    { key: "password", who: "buyer", text: "Change the password and log out of all other sessions." },
    { key: "twofa", who: "buyer", text: "Turn on two-factor authentication with your own app." },
  ],
  tiktok: [
    { key: "login", who: "seller", text: "Put the login, email access and phone details in the sealed box." },
    { key: "signin", who: "buyer", text: "Sign in and check followers, videos and analytics." },
    { key: "email", who: "buyer", text: "Change the email to one only you control." },
    { key: "phone", who: "buyer", text: "Replace the phone number with yours." },
    { key: "password", who: "buyer", text: "Change the password and remove other devices." },
  ],
  youtube: [
    { key: "manager", who: "seller", text: "Add your Google account as a Manager of the channel's brand account." },
    { key: "accept", who: "buyer", text: "Accept the manager invite from YouTube." },
    { key: "wait", who: "buyer", text: "Wait out Google's 7-day period before ownership can move." },
    { key: "owner", who: "seller", text: "Make your account the Primary owner." },
    { key: "remove", who: "buyer", text: "Remove the seller's access and check the AdSense link." },
  ],
};
