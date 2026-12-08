import { DefaultSession } from "next-auth";

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      name?: string | null;
      email: string;
      role: string;
      phoneNumber?: string | null;
      profileImage: string | null;
      accessToken: string | null;
    } & DefaultSession["user"];
    // Set when the backend session could not be refreshed (user must sign in again)
    error?: "RefreshTokenError";
  }

  interface User {
    id: string;
    name?: string | null;
    email: string;
    role: string;
    phoneNumber?: string | null;
    profileImage: string | null;
    accessToken: string | null;
    refreshToken?: string | null;
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    id: string;
    name?: string | null;
    email: string;
    role: string;
    phoneNumber?: string | null;
    profileImage: string | null;
    accessToken: string | null;
    // Backend refresh token; kept in the encrypted session cookie, never exposed to the browser session
    refreshToken?: string | null;
    accessTokenExpires?: number | null;
    // Last time the backend session was confirmed valid (ms)
    lastCheckedAt?: number;
    error?: "RefreshTokenError";
  }
}
