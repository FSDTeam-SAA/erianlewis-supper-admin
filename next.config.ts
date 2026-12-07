import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    remotePatterns: [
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