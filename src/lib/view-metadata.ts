import type { Metadata } from "next";

/** Auth UI routes share a page file across several named, validated views. */
export function viewMetadata(path: string, validPaths: ReadonlySet<string>): Metadata {
  if (!validPaths.has(path)) return { title: "Page Not Found" };
  const title = path.split("-").map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(" ");
  return { title };
}
