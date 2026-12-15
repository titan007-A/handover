// Demo data: an admin, a few sellers and buyers, and listings across platforms and niches.
// Handles stay hidden on every seeded listing so none of them points at a real account.
import { randomInt } from "node:crypto";
import { sql } from "drizzle-orm";
import { db, pg } from "@/db";
import { listings, priceHistory, users, type Platform } from "@/db/schema";
import { hashPassword } from "@/lib/auth/password";
import { publicId, verifyCode } from "@/lib/ids";

const password = process.env.SEED_PASSWORD ?? "demo-password-2026";

const PEOPLE = [
  { username: "admin", email: "admin@handover.test", role: "admin" as const, kyc: "verified" as const },
  { username: "northpeak_media", email: "northpeak@handover.test", kyc: "verified" as const },
  { username: "kavya_creates", email: "kavya@handover.test", kyc: "verified" as const },
  { username: "loopstudio", email: "loop@handover.test", kyc: "none" as const },
  { username: "dmitri_pages", email: "dmitri@handover.test", kyc: "none" as const },
  { username: "brightside_co", email: "brightside@handover.test", kyc: "verified" as const },
  { username: "buyer_sam", email: "sam@handover.test", kyc: "none" as const },
  { username: "buyer_ria", email: "ria@handover.test", kyc: "none" as const },
];

type Seed = [Platform, string, string, number, number, string[], string];

// platform, niche, title, followers, price ($), audience, description
const LISTINGS: Seed[] = [
  ["instagram", "fitness", "Home workout page with a loyal US audience", 48_200, 1_450, ["US", "CA", "GB"], "Short daily workouts, no gym needed. Reels get 20–60k views. Growth is all organic, never bought followers or used bots. Selling because I am moving to coaching full time."],
  ["instagram", "fitness", "Calisthenics and mobility reels", 126_000, 4_900, ["US", "IN", "GB"], "Calisthenics progressions and mobility routines. Two brand deals a month on average with fitness apparel. Comes with the content library of 400+ clips."],
  ["instagram", "food", "Vegan recipes page, high saves", 73_500, 2_300, ["US", "GB", "AU"], "Step-by-step vegan recipes in carousel form. Saves are unusually high, which keeps reach strong. Original email included."],
  ["instagram", "travel", "Hidden beaches of Southeast Asia", 211_000, 6_800, ["US", "DE", "GB"], "Travel page focused on lesser-known beaches. Regular paid collaborations with hotels. Includes a list of past sponsors and rate card."],
  ["instagram", "memes", "Office humour meme page", 392_000, 5_200, ["US", "IN", "PH"], "Relatable office and remote-work memes. Very high comment rate. Posting twice a day keeps it growing about 4k a week."],
  ["instagram", "fashion", "Streetwear outfits and drops", 88_000, 2_900, ["US", "GB", "FR"], "Outfit grids and sneaker drops. Audience is 18–24, mostly men. Affiliate links in bio earn around $300 a month."],
  ["instagram", "finance", "Personal finance tips for beginners", 54_300, 3_100, ["IN", "US", "AE"], "Simple carousels on budgeting, SIPs and credit scores. Strong Indian audience, good for fintech promotions."],
  ["instagram", "pets", "Golden retriever daily life", 167_000, 3_800, ["US", "CA", "GB"], "Wholesome dog content. Pet food and accessory brands reach out every week. All original videos."],
  ["instagram", "quotes", "Stoic quotes, minimalist design", 245_000, 2_600, ["US", "IN", "NG"], "Clean typographic posts with stoic quotes. Very easy to run: templates included."],
  ["instagram", "luxury", "Supercars and watches", 312_000, 9_400, ["AE", "US", "GB"], "Luxury lifestyle page with a wealthy Gulf audience. Watch dealers pay for features."],
  ["instagram", "beauty", "Skincare routines for oily skin", 39_800, 1_200, ["IN", "US", "PK"], "Honest skincare reviews and routines. Engaged audience of women 18–30."],
  ["instagram", "photography", "Street photography in black and white", 26_400, 750, ["US", "DE", "JP"], "Curated street photography features. Photographers submit work daily; easy to keep posting."],
  ["instagram", "tech", "Desk setups and productivity gear", 97_000, 3_300, ["US", "GB", "DE"], "Desk setup features and gadget reviews. Amazon affiliate income included in revenue."],
  ["instagram", "cars", "JDM car culture page", 141_000, 3_900, ["US", "JP", "GB"], "Japanese car culture: builds, meets and history posts. Very active comments."],
  ["instagram", "motivation", "Morning motivation reels", 58_000, 980, ["US", "IN", "NG"], "Motivational voiceover reels. Growing steadily without ads."],
  ["youtube", "gaming", "Minecraft builds channel, monetised", 84_000, 7_800, ["US", "GB", "CA"], "Long-form Minecraft building tutorials. Monetised for two years. Steady 300k views a month from search."],
  ["youtube", "tech", "Budget phone reviews, monetised", 142_000, 14_500, ["IN", "US", "PK"], "Honest reviews of phones under $300. Monetised, with sponsorships from two phone brands."],
  ["youtube", "education", "Exam prep: physics explained", 61_000, 6_200, ["IN", "PK", "BD"], "Physics explainers for high school exams. Evergreen views from search every exam season."],
  ["youtube", "finance", "Investing basics, faceless channel", 38_500, 4_400, ["US", "CA", "GB"], "Faceless animated explainers on index funds and compounding. High RPM finance niche."],
  ["youtube", "music", "Lo-fi study beats", 230_000, 11_000, ["US", "BR", "DE"], "Lo-fi playlists and live streams. All music licensed for the channel; licences transfer with it."],
  ["youtube", "food", "Street food tours across India", 175_000, 12_800, ["IN", "US", "GB"], "Street food vlogs from 40+ cities. Monetised, with regional food brand sponsors."],
  ["youtube", "diy", "Woodworking for beginners", 52_000, 5_100, ["US", "CA", "AU"], "Beginner woodworking projects. Tool affiliate links bring in extra income."],
  ["youtube", "asmr", "Soft-spoken ASMR, monetised", 96_000, 6_900, ["US", "GB", "PH"], "Relaxing soft-spoken ASMR. Loyal audience and strong watch time."],
  ["youtube", "anime", "Anime recaps and theories", 121_000, 8_300, ["US", "PH", "BR"], "Anime recap videos and fan theories. Long watch time per viewer."],
  ["youtube", "sports", "Football tactics breakdowns", 44_000, 3_600, ["GB", "US", "NG"], "Tactical analysis of top-league matches. Growing fast this season."],
  ["youtube", "health", "Yoga for back pain", 67_000, 5_800, ["US", "IN", "GB"], "Gentle yoga routines targeting back pain. Very evergreen; most views come from search."],
  ["tiktok", "fitness", "Gym transformation clips", 310_000, 3_400, ["US", "GB", "AU"], "Before-and-after transformations and gym tips. Creator Rewards eligible."],
  ["tiktok", "memes", "Cat memes with captions", 820_000, 6_200, ["US", "MX", "BR"], "Cat videos with captions. Several posts over 5M views. Creator Rewards eligible."],
  ["tiktok", "food", "One-pan dinners in 60 seconds", 156_000, 2_100, ["US", "GB", "CA"], "Quick one-pan recipes. Cookware brands send products monthly."],
  ["tiktok", "beauty", "Makeup tutorials for brown skin", 94_000, 1_650, ["IN", "US", "GB"], "Makeup tutorials and product swatches for deeper skin tones."],
  ["tiktok", "education", "History facts in under a minute", 430_000, 4_700, ["US", "GB", "IN"], "Short history facts with strong hooks. Very high share rate."],
  ["tiktok", "fashion", "Thrift flips and styling", 67_000, 900, ["US", "GB", "CA"], "Thrift hauls and flips. TikTok Shop affiliate active."],
  ["tiktok", "gaming", "Fortnite clips and montages", 288_000, 2_800, ["US", "BR", "MX"], "Fortnite highlight montages. Young, very active audience."],
  ["tiktok", "travel", "Budget travel hacks", 112_000, 1_900, ["US", "IN", "GB"], "Cheap flight hacks and itineraries. Travel booking affiliate links set up."],
  ["tiktok", "pets", "Parrot that talks back", 540_000, 7_400, ["US", "GB", "AU"], "A very talkative parrot. Multiple viral videos; licensing requests come in regularly."],
  ["tiktok", "motivation", "Gym motivation edits", 72_000, 650, ["US", "IN", "PH"], "Motivational edits with trending audio."],
  ["tiktok", "crypto", "Crypto news explained simply", 46_000, 1_350, ["US", "NG", "IN"], "Daily crypto news in plain words. Exchanges pay for mentions."],
];

const rnd = (min: number, max: number) => randomInt(min, max + 1);

async function main() {
  const hash = await hashPassword(password);
  await db.execute(sql`truncate users, listings, price_history, orders, offers, conversations, messages, notifications, outbox, audit_log, sessions, rate_limits restart identity cascade`);

  const ids: string[] = [];
  for (const p of PEOPLE) {
    const [row] = await db
      .insert(users)
      .values({
        username: p.username,
        email: p.email,
        passwordHash: hash,
        role: p.role ?? "user",
        kycStatus: p.kyc,
        emailVerifiedAt: new Date(),
        createdAt: new Date(Date.now() - rnd(40, 400) * 86_400_000),
      })
      .returning({ id: users.id });
    ids.push(row!.id);
  }
  const sellers = ids.slice(1, 6);

  for (const [i, [platform, niche, title, followers, price, countries, description]] of LISTINGS.entries()) {
    const daysLive = rnd(0, 55);
    const liveAt = new Date(Date.now() - daysLive * 86_400_000 - rnd(0, 86_000) * 1000);
    const monetized = platform === "youtube" || (platform === "tiktok" && followers > 100_000) || rnd(0, 3) === 0;
    const pending = i % 13 === 5;
    const handle = `${niche}${title.split(" ")[0]!.toLowerCase().replace(/[^a-z]/g, "")}${rnd(10, 99)}`;
    const [row] = await db
      .insert(listings)
      .values({
        publicId: publicId(),
        sellerId: sellers[i % sellers.length]!,
        platform,
        handle,
        title,
        niche,
        tags: [niche, platform === "youtube" ? "monetised" : "organic", countries[0]!.toLowerCase()],
        description,
        followers,
        avgViews: Math.round(followers * (platform === "tiktok" ? rnd(15, 60) : rnd(8, 30)) / 100),
        engagementBp: platform === "youtube" ? rnd(250, 700) : rnd(180, 950),
        posts: platform === "youtube" ? rnd(60, 420) : rnd(150, 1400),
        accountYear: rnd(2016, 2024),
        monetized,
        monthlyRevenueCents: monetized ? rnd(80, 1600) * 100 : null,
        audienceCountries: countries,
        ogEmail: rnd(0, 2) > 0,
        priceCents: price * 100,
        openToOffers: rnd(0, 4) > 0,
        feePayer: (["buyer", "buyer", "split", "seller"] as const)[i % 4],
        status: pending ? "pending" : "live",
        verifyCode: verifyCode(),
        ownershipVerifiedAt: pending ? null : liveAt,
        featuredUntil: i % 9 === 0 ? new Date(Date.now() + 5 * 86_400_000) : null,
        submittedAt: liveAt,
        liveAt: pending ? null : liveAt,
        createdAt: liveAt,
      })
      .returning({ id: listings.id });
    if (!pending) await db.insert(priceHistory).values({ listingId: row!.id, priceCents: price * 100, createdAt: liveAt });
  }

  await db.execute(sql`select refresh_search_words()`);
  console.log(`seeded ${PEOPLE.length} users and ${LISTINGS.length} listings`);
  console.log(`logins: admin@handover.test, northpeak@handover.test, sam@handover.test … password: ${password}`);
  await pg.end();
}

main().catch(async (err) => {
  console.error(err);
  await pg.end();
  process.exit(1);
});
