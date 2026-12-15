"use client";

import { useActionState, useState } from "react";
import { Button, Field, Notice, checkClass, errorClass, hintClass, inputClass, labelClass } from "@/components/ui";
import type { FormState } from "@/lib/form";
import { COUNTRIES } from "@/lib/listings/countries";
import { NICHES } from "@/lib/listings/niches";
import { dealAmounts, formatUsd, parseUsd, type FeePayer } from "@/lib/money";
import { saveListing } from "../actions";
import s from "../sell.module.css";

export type ListingDefaults = {
  title: string;
  niche: string;
  tags: string;
  description: string;
  followers: string;
  avgViews: string;
  engagement: string;
  posts: string;
  accountYear: string;
  monetized: boolean;
  monthlyRevenue: string;
  audienceCountries: string[];
  ogEmail: boolean;
  price: string;
  openToOffers: boolean;
  minOffer: string;
  feePayer: FeePayer;
  showHandle: boolean;
};

export function FeePreview({ price, payer }: { price: string; payer: FeePayer }) {
  const cents = parseUsd(price);
  if (!cents || cents < 1000) return null;
  const d = dealAmounts(cents, payer);
  return (
    <div className={s.fee} aria-live="polite">
      <span>Escrow fee</span>
      <b>{formatUsd(d.feeCents)}</b>
      <span>Buyer pays</span>
      <b>{formatUsd(d.buyerTotalCents)}</b>
      <span>You receive</span>
      <b>{formatUsd(d.sellerNetCents)}</b>
    </div>
  );
}

export function ListingForm({ id, defaults, audience }: { id: string; defaults: ListingDefaults; audience: string }) {
  const [state, action, pending] = useActionState(saveListing.bind(null, id), {} as FormState);
  const sent = state.values;
  const v = (key: keyof ListingDefaults) => (sent ? (sent[key] ?? "") : String(defaults[key] ?? ""));
  const on = (key: keyof ListingDefaults) => (sent ? sent[key] === "on" : Boolean(defaults[key]));
  const err = state.errors ?? {};

  const [price, setPrice] = useState(defaults.price);
  const [payer, setPayer] = useState<FeePayer>(defaults.feePayer);
  const [offers, setOffers] = useState(defaults.openToOffers);
  const countries = sent ? (sent.audienceCountries ?? "").split(",") : defaults.audienceCountries;

  return (
    <form action={action} className={s.fieldset} noValidate>
      {state.message && <Notice tone={state.ok ? "ok" : "err"}>{state.message}</Notice>}

      <fieldset className={s.fieldset}>
        <legend className={s.legend}>About the account</legend>
        <Field label="Title" name="title" defaultValue={v("title")} maxLength={80} error={err.title} hint="What a buyer sees first. Example: Home workout page, US audience, 48k followers." />
        <div className={s.grid2}>
          <Field label="Niche" name="niche" error={err.niche}>
            <select id="f-niche" name="niche" className={inputClass} defaultValue={v("niche")}>
              {Object.entries(NICHES).map(([key, label]) => (
                <option key={key} value={key}>{label}</option>
              ))}
            </select>
          </Field>
          <Field label="Tags" name="tags" defaultValue={v("tags")} hint="Up to 8, separated by commas." error={err.tags} />
        </div>
        <Field label="Description" name="description" error={err.description} hint="How it grew, what content works, why you are selling, what is included.">
          <textarea id="f-description" name="description" className={inputClass} defaultValue={v("description")} maxLength={4000} rows={7} />
        </Field>
      </fieldset>

      <hr className={s.rule} />

      <fieldset className={s.fieldset}>
        <legend className={s.legend}>Numbers</legend>
        <div className={s.grid2}>
          <Field label={audience === "subscribers" ? "Subscribers" : "Followers"} name="followers" inputMode="decimal" defaultValue={v("followers")} error={err.followers} hint="48200 or 48.2k" />
          <Field label="Average views per post" name="avgViews" inputMode="decimal" defaultValue={v("avgViews")} error={err.avgViews} />
          <Field label="Engagement rate (%)" name="engagement" inputMode="decimal" defaultValue={v("engagement")} error={err.engagement} />
          <Field label={audience === "subscribers" ? "Videos" : "Posts"} name="posts" inputMode="numeric" defaultValue={v("posts")} error={err.posts} />
          <Field label="Year the account was made" name="accountYear" inputMode="numeric" defaultValue={v("accountYear")} error={err.accountYear} />
          <Field label="Monthly revenue (USD)" name="monthlyRevenue" inputMode="decimal" defaultValue={v("monthlyRevenue")} error={err.monthlyRevenue} hint="Leave empty if it earns nothing yet." />
        </div>
        <div className={s.fieldset}>
          <span className={labelClass}>Top audience countries</span>
          <span className={hintClass}>Pick up to three.</span>
          <div className={s.chips}>
            {Object.entries(COUNTRIES).map(([code, name]) => (
              <label key={code}>
                <input type="checkbox" name="audienceCountries" value={code} defaultChecked={countries.includes(code)} />
                {name}
              </label>
            ))}
          </div>
        </div>
        <label className={checkClass}>
          <input type="checkbox" name="monetized" defaultChecked={on("monetized")} />
          <span>The account is monetised (partner program, creator fund or similar)</span>
        </label>
        <label className={checkClass}>
          <input type="checkbox" name="ogEmail" defaultChecked={on("ogEmail")} />
          <span>The original email the account was made with is included</span>
        </label>
      </fieldset>

      <hr className={s.rule} />

      <fieldset className={s.fieldset}>
        <legend className={s.legend}>Price</legend>
        <div className={s.grid2}>
          <Field label="Price (USD)" name="price" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} error={err.price} />
          <Field label="Who pays the escrow fee" name="feePayer">
            <select id="f-feePayer" name="feePayer" className={inputClass} value={payer} onChange={(e) => setPayer(e.target.value as FeePayer)}>
              <option value="buyer">The buyer</option>
              <option value="split">Split 50 / 50</option>
              <option value="seller">I pay it</option>
            </select>
          </Field>
        </div>
        <FeePreview price={price} payer={payer} />
        <label className={checkClass}>
          <input type="checkbox" name="openToOffers" checked={offers} onChange={(e) => setOffers(e.target.checked)} />
          <span>Accept offers below the price</span>
        </label>
        {offers && (
          <Field label="Lowest offer you will see (USD, optional)" name="minOffer" inputMode="decimal" defaultValue={v("minOffer")} error={err.minOffer} hint="Offers below this are blocked." />
        )}
        <label className={checkClass}>
          <input type="checkbox" name="showHandle" defaultChecked={on("showHandle")} />
          <span>
            Show the full handle publicly. <span className={hintClass}>Off by default: buyers see a masked handle until you accept a deal.</span>
          </span>
        </label>
        {err.showHandle && <span className={errorClass}>{err.showHandle}</span>}
      </fieldset>

      <div className={s.stickyActions}>
        <span className="muted">{pending ? "Saving…" : "Save before you leave the page."}</span>
        <Button type="submit" variant="primary" disabled={pending}>
          Save details
        </Button>
      </div>
    </form>
  );
}
