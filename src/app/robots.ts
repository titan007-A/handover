import type { MetadataRoute } from "next";
import { env } from "@/lib/env";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/account", "/admin", "/orders", "/pay", "/sell/", "/create/", "/api"] },
    sitemap: `${env().APP_URL}/sitemap.xml`,
  };
}
