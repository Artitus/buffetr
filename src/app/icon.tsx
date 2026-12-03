import { ImageResponse } from "next/og";
import { Mark } from "@/components/seo/Mark";

export const contentType = "image/png";

export function generateImageMetadata() {
  return [192, 512].map((size) => ({
    id: String(size),
    size: { width: size, height: size },
    contentType,
  }));
}

export default async function Icon({ id }: { id: Promise<string | number> }) {
  const size = Number(await id) || 512;
  return new ImageResponse(<Mark size={size} />, { width: size, height: size });
}
