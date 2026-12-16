import type { Metadata, Viewport } from "next";
import { NexusApp } from "@/features/nexus3d";

export const metadata: Metadata = {
  title: "NEXUS 3D: File System & Directory Simulator",
  description: "Build and explore single-level, two-level, tree and acyclic-graph directory structures in an interactive 3D simulator.",
};

export const viewport: Viewport = { themeColor: "#060a24", width: "device-width", initialScale: 1 };

export default function Nexus3DPage() {
  return <NexusApp />;
}
