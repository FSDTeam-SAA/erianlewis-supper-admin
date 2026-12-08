import type { NextConfig } from "next";

type RemotePattern = NonNullable<NonNullable<NextConfig["images"]>["remotePatterns"]>[number];

// Photos and logos stored with STORAGE_DRIVER=local are served by the backend at /uploads/...
const backendUploads = (): RemotePattern[] => {
  try {
    const url = new URL(process.env.NEXT_PUBLIC_BACKEND_API_URL || "");
    return [{
      protocol: url.protocol.replace(":", "") as "http" | "https",
      hostname: url.hostname,
      ...(url.port ? { port: url.port } : {}),
      pathname: "/uploads/**",
    }];
  } catch {
    return [];
  }
};

const nextConfig: NextConfig = {
  images: {
    remotePatterns: [
      ...backendUploads(),
      {
        protocol: "https",
        hostname: "res.cloudinary.com",
      },
      {
        protocol: "https",
        hostname: "images.unsplash.com",
      },
    ],
  },
  // Plans and billing were removed (payments happen outside the platform).
  async redirects() {
    return [
      { source: "/plan", destination: "/", permanent: false },
      { source: "/plan/:path*", destination: "/", permanent: false },
      { source: "/billing", destination: "/", permanent: false },
      { source: "/billing/:path*", destination: "/", permanent: false },
    ];
  },
};

export default nextConfig;