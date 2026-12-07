/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextAuthOptions } from "next-auth";
import { JWT } from "next-auth/jwt";
import CredentialsProvider from "next-auth/providers/credentials";
import { isAdminRole } from "./roles";

export const SESSION_COOKIE_NAME = "next-auth.session-token-delivaryboy";

// Reads the `exp` claim (seconds) of a backend JWT without verifying it.
const getTokenExpiry = (jwt?: string | null): number | null => {
  if (!jwt) return null;
  try {
    const payload = JSON.parse(Buffer.from(jwt.split(".")[1], "base64url").toString("utf8"));
    return typeof payload.exp === "number" ? payload.exp * 1000 : null;
  } catch {
    return null;
  }
};

// Exchanges the backend refresh token for a new access/refresh token pair.
const refreshBackendToken = async (token: JWT): Promise<JWT> => {
  try {
    const res = await fetch(`${process.env.NEXT_PUBLIC_BACKEND_API_URL}/auth/refresh-access-token`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refreshToken: token.refreshToken }),
    });
    const json = await res.json();
    if (!res.ok || !json?.status || !json?.data?.accessToken) throw new Error("refresh failed");

    return {
      ...token,
      accessToken: json.data.accessToken,
      refreshToken: json.data.refreshToken ?? token.refreshToken,
      accessTokenExpires: getTokenExpiry(json.data.accessToken),
      error: undefined,
    };
  } catch {
    return { ...token, accessToken: null, error: "RefreshTokenError" };
  }
};

// How often the dashboard re-checks that its backend session is still valid.
// A super admin can deactivate, delete or re-role an admin, which ends their
// backend sessions at once; this check signs the dashboard out within a minute.
const SESSION_CHECK_INTERVAL_MS = 60_000;

// true = still valid, false = ended by the backend, null = could not tell (e.g. API down).
const isBackendSessionValid = async (accessToken: string): Promise<boolean | null> => {
  try {
    const res = await fetch(`${process.env.NEXT_PUBLIC_BACKEND_API_URL}/user/me`, {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: "no-store",
    });
    if (res.status === 401 || res.status === 403) return false;
    return res.ok ? true : null;
  } catch {
    return null;
  }
};

export const authOptions: NextAuthOptions = {
  secret: process.env.NEXTAUTH_SECRET,

  session: {
    strategy: "jwt",
    maxAge: 7 * 24 * 60 * 60, // 7 days
  },

  cookies: {
    sessionToken: {
      name: SESSION_COOKIE_NAME,
      options: {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        secure: process.env.NODE_ENV === "production",
      },
    },
  },

  providers: [
    CredentialsProvider({
      name: "Credentials",

      credentials: {
        email: {
          label: "Email",
          type: "text",
          placeholder: "email",
        },
        password: {
          label: "Password",
          type: "password",
          placeholder: "password",
        },
      },

      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) {
          throw new Error("Please enter your email and password");
        }

        try {
          const res = await fetch(
            `${process.env.NEXT_PUBLIC_BACKEND_API_URL}/auth/login`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                email: credentials.email,
                password: credentials.password,
              }),
            }
          );

          const response = await res.json();

          if (!res.ok || !response?.status) {
            throw new Error(response?.message || "Login failed");
          }

          const user = response?.data?.user;
          const accessToken = response?.data?.accessToken;
          const refreshToken = response?.data?.refreshToken;

          if (!user) {
            throw new Error("User data not found");
          }

          // Only admin accounts may use the dashboard.
          if (!isAdminRole(user.role)) {
            // End the backend session that was just created for this login.
            if (accessToken) {
              await fetch(`${process.env.NEXT_PUBLIC_BACKEND_API_URL}/auth/logout`, {
                method: "POST",
                headers: { Authorization: `Bearer ${accessToken}` },
              }).catch(() => undefined);
            }
            throw new Error("This account does not have admin access");
          }

          const name = [user.firstName, user.lastName].filter(Boolean).join(" ") || user.email;

          return {
            id: user._id,
            name,
            email: user.email,
            phoneNumber: user.phone || null,
            role: user.role,
            profileImage: user.profileImage || null,
            accessToken: accessToken || null,
            refreshToken: refreshToken || null,
          };
        } catch (error) {
          const message =
            error instanceof Error
              ? error.message
              : "Authentication failed";

          throw new Error(message);
        }
      },
    }),
  ],

  callbacks: {
    async jwt({ token, user }: { token: JWT; user?: any }) {
      if (user) {
        return {
          ...token,
          id: user.id,
          name: user.name,
          email: user.email,
          phoneNumber: user.phoneNumber,
          role: user.role,
          profileImage: user.profileImage,
          accessToken: user.accessToken,
          refreshToken: user.refreshToken,
          accessTokenExpires: getTokenExpiry(user.accessToken),
          lastCheckedAt: Date.now(),
          error: undefined,
        };
      }

      if (token.error || !token.accessToken) return token;

      // Refresh the backend access token shortly before it expires.
      const expires = token.accessTokenExpires;
      if (token.refreshToken && expires && Date.now() > expires - 60_000) {
        return refreshBackendToken(token);
      }

      if (!token.lastCheckedAt || Date.now() - token.lastCheckedAt > SESSION_CHECK_INTERVAL_MS) {
        const valid = await isBackendSessionValid(token.accessToken);
        if (valid === false) {
          // The refresh fails too when the backend ended every session; that sets RefreshTokenError.
          return refreshBackendToken({ ...token, lastCheckedAt: Date.now() });
        }
        return { ...token, lastCheckedAt: Date.now() };
      }
      return token;
    },

    async session({ session, token }: { session: any; token: JWT }) {
      session.user = {
        id: token.id,
        name: token.name,
        email: token.email,
        phoneNumber: token.phoneNumber,
        role: token.role,
        profileImage: token.profileImage,
        accessToken: token.accessToken,
      };
      session.error = token.error;
      return session;
    },
  },
};
