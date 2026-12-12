import type { MetadataRoute } from "next";
import { manifestConfig } from "@/pwa/manifest.config";

export default function manifest(): MetadataRoute.Manifest {
  return manifestConfig;
}
